"""
Waseem_Grandmaster_Singular - MT5 DEMO bridge
Runs next to an MT5 terminal that is ALREADY logged in to a DEMO account.
No password is stored: mt5.initialize() attaches to the logged-in terminal.
DEMO ONLY: refuses to connect or trade on any non-demo account.

Run:  python bridge.py      ->  http://127.0.0.1:8000
API:  GET /status   POST /start  /pause  /stop  /shutdown
"""
import atexit
import os
import signal as signal_mod
import sys
import threading
import time

import MetaTrader5 as mt5
from flask import Flask, jsonify, request
from flask_cors import CORS

SYMBOL = "XAUUSD"
LOT = 0.01
SL_PIPS = 150
TP_PIPS = 300
MAGIC = 20261112
MIN_MOVE = 2.5
LOOP_INTERVAL = 2.0
RECONNECT_EVERY = 5.0

app = Flask(__name__)
CORS(app)

lock = threading.Lock()
stop_event = threading.Event()
state = {"status": "STOPPED", "msg": "Not connected", "connected": False, "last_try": 0.0}
cfg = {"sl": 0.0, "tp": 0.0, "digits": 2}


def mt5_shutdown():
    try:
        mt5.shutdown()
    except Exception:
        pass


def connect():
    state["last_try"] = time.time()
    state["connected"] = False
    mt5_shutdown()
    if not mt5.initialize():
        return False, f"MT5 init failed: {mt5.last_error()}"
    acc = mt5.account_info()
    if acc is None:
        mt5_shutdown()
        return False, "No account info. Log in to MT5 (DEMO) first."
    if acc.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO:
        mt5_shutdown()
        return False, "NOT a demo account. Refusing to connect."
    info = mt5.symbol_info(SYMBOL)
    if info is None:
        mt5_shutdown()
        return False, f"Symbol {SYMBOL} not found at your broker."
    if not mt5.symbol_select(SYMBOL, True):
        mt5_shutdown()
        return False, f"Could not select {SYMBOL} in Market Watch."
    point = info.point or 0.01
    pip = point * 10 if info.digits <= 2 else point * 100
    cfg["sl"], cfg["tp"], cfg["digits"] = SL_PIPS * pip, TP_PIPS * pip, info.digits
    state["connected"] = True
    return True, f"Connected to DEMO account {acc.login}"


def is_demo():
    acc = mt5.account_info()
    return bool(acc and acc.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO)


def my_positions():
    return [p for p in (mt5.positions_get(symbol=SYMBOL) or []) if p.magic == MAGIC]


def filling_type():
    info = mt5.symbol_info(SYMBOL)
    fm = info.filling_mode if info else 0
    if fm & 2:
        return mt5.ORDER_FILLING_IOC
    if fm & 1:
        return mt5.ORDER_FILLING_FOK
    return mt5.ORDER_FILLING_RETURN


def get_signal():
    bars = mt5.copy_rates_from_pos(SYMBOL, mt5.TIMEFRAME_M1, 0, 10)
    if bars is None or len(bars) < 10:
        return "WAIT", 0
    if hasattr(bars, "dtype"):
        d = float(bars[-1]["close"] - bars[0]["close"])
    else:
        d = float(bars[-1].close - bars[0].close)
    conf = min(100, round(abs(d) * 20))
    if abs(d) < MIN_MOVE:
        return "WAIT", conf
    return ("BUY" if d > 0 else "SELL"), conf


def open_trade(side):
    if my_positions() or not is_demo():
        return
    tick = mt5.symbol_info_tick(SYMBOL)
    if tick is None:
        return
    buy = side == "BUY"
    price = tick.ask if buy else tick.bid
    d = cfg["digits"]
    res = mt5.order_send({
        "action": mt5.TRADE_ACTION_DEAL, "symbol": SYMBOL, "volume": LOT,
        "type": mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL,
        "price": price,
        "sl": round(price - cfg["sl"] if buy else price + cfg["sl"], d),
        "tp": round(price + cfg["tp"] if buy else price - cfg["tp"], d),
        "deviation": 20, "magic": MAGIC, "comment": "Singular demo",
        "type_time": mt5.ORDER_TIME_GTC, "type_filling": filling_type(),
    })
    state["msg"] = f"{side} sent: retcode {getattr(res, 'retcode', 'n/a')}"


def close_all():
    tick = mt5.symbol_info_tick(SYMBOL)
    if tick is None:
        state["msg"] = "No tick available; could not close trade"
        return
    for p in my_positions():
        buy = p.type == mt5.POSITION_TYPE_BUY
        try:
            mt5.order_send({
                "action": mt5.TRADE_ACTION_DEAL, "symbol": SYMBOL, "volume": p.volume,
                "type": mt5.ORDER_TYPE_SELL if buy else mt5.ORDER_TYPE_BUY,
                "position": p.ticket, "price": tick.bid if buy else tick.ask,
                "deviation": 20, "magic": MAGIC, "comment": "Singular stop",
                "type_time": mt5.ORDER_TIME_GTC, "type_filling": filling_type(),
            })
        except Exception as exc:
            state["msg"] = f"close error: {exc}"


def snapshot():
    """Build the /status payload. Caller holds `lock`."""
    if not state["connected"] and time.time() - state["last_try"] > RECONNECT_EVERY:
        ok, msg = connect()
        state["msg"] = msg
    acc = tick = None
    pos, sig = [], ("WAIT", 0)
    if state["connected"]:
        try:
            acc = mt5.account_info()
            tick = mt5.symbol_info_tick(SYMBOL)
            pos = my_positions()
            sig = get_signal()
            if acc is None:
                state["connected"] = False
                state["status"] = "STOPPED"
                state["msg"] = "MT5 connection lost"
        except Exception as exc:
            state["msg"] = f"status error: {exc}"
    ot = None
    if pos:
        p = pos[0]
        ot = {"side": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL",
              "price": p.price_open, "profit": p.profit}
    return {
        "backend": "online", "status": state["status"], "msg": state["msg"],
        "demo": bool(acc and acc.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO),
        "balance": acc.balance if acc else None, "equity": acc.equity if acc else None,
        "symbol": SYMBOL, "connected": state["connected"], "open_trade": ot,
        "price": tick.bid if tick else None, "signal": sig[0], "confidence": sig[1],
    }


def loop():
    while not stop_event.is_set():
        try:
            with lock:
                if state["status"] == "RUNNING" and state["connected"]:
                    label, _ = get_signal()
                    if label != "WAIT":
                        open_trade(label)
        except Exception as exc:
            state["msg"] = f"loop error: {exc}"
        stop_event.wait(LOOP_INTERVAL)


@app.get("/status")
def status():
    with lock:
        return jsonify(snapshot())


@app.post("/start")
def start():
    with lock:
        ok, msg = connect()
        state["msg"] = msg
        state["status"] = "RUNNING" if ok else "STOPPED"
        return jsonify(snapshot())


@app.post("/pause")
def pause():
    with lock:
        if state["status"] == "RUNNING":
            state["status"] = "PAUSED"
            state["msg"] = "Bot paused."
        return jsonify(snapshot())


@app.post("/stop")
def stop():
    with lock:
        state["status"] = "STOPPED"
        if state["connected"]:
            close_all()
        state["msg"] = "Bot stopped." if state["connected"] else state["msg"]
        return jsonify(snapshot())


@app.post("/shutdown")
def shutdown():
    with lock:
        state["status"] = "STOPPED"
        if state["connected"]:
            close_all()
        stop_event.set()
        mt5_shutdown()
        state["connected"] = False
    threading.Timer(0.5, lambda: os._exit(0)).start()
    return jsonify({"ok": True, "msg": "Bridge shutting down"})


def _cleanup():
    stop_event.set()
    mt5_shutdown()


def _on_signal(signum, frame):
    _cleanup()
    sys.exit(0)


atexit.register(_cleanup)
for _s in ("SIGINT", "SIGTERM"):
    if hasattr(signal_mod, _s):
        signal_mod.signal(getattr(signal_mod, _s), _on_signal)


if __name__ == "__main__":
    with lock:
        ok, msg = connect()
        state["msg"] = msg
    threading.Thread(target=loop, daemon=True).start()
    app.run(host="127.0.0.1", port=8000, threaded=True)