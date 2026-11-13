"""
Waseem_Grandmaster_Singular - MT5 DEMO bridge
Run on your Windows PC next to MT5 (already logged in to a DEMO account).
No password is stored: mt5.initialize() attaches to the logged-in terminal.

API (127.0.0.1:8000): GET /status   POST /start /pause /stop /shutdown
"""
import atexit
import os
import signal
import sys
import threading
import time

import MetaTrader5 as mt5
from flask import Flask, jsonify
from flask_cors import CORS

SYMBOL = os.environ.get("MT5_SYMBOL", "XAUUSD")   # auto-tries XAUUSDm too (Exness)
EXPECTED_LOGIN = os.environ.get("EXPECTED_LOGIN", "")  # optional: refuse any other account
LOT = 0.01
SL_PIPS = 150
TP_PIPS = 300
MAGIC = 20261112
MIN_MOVE = 2.5           # signal: price moved >= 2.5 over the last 10 M1 bars
LOOP_INTERVAL = 2.0
RECONNECT_EVERY = 10     # seconds between reconnect tries while MT5 is not attached

app = Flask(__name__)
CORS(app)

lock = threading.Lock()  # EVERY MT5 call happens while holding this lock
state = {"status": "STOPPED", "msg": "Not connected", "connected": False, "last_try": 0.0}
DIST = {"sl": 0.0, "tp": 0.0}
_stop_event = threading.Event()
_loop_thread = None


# ---------- helpers: call these only while holding `lock` ----------
def mt5_shutdown():
    try:
        mt5.shutdown()
    except Exception:
        pass


def connect():
    """Connect, and REFUSE anything that is not a DEMO account."""
    global SYMBOL
    mt5_shutdown()  # clean slate so re-start works
    if not mt5.initialize(timeout=5000):
        return False, f"MT5 init failed: {mt5.last_error()}"
    acc = mt5.account_info()
    if acc is None:
        mt5_shutdown()
        return False, "No account info. Log in to MT5 first."
    if acc.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO:
        mt5_shutdown()
        return False, "NOT a demo account. Refusing to connect."
    if EXPECTED_LOGIN and str(acc.login) != EXPECTED_LOGIN:
        mt5_shutdown()
        return False, "Logged-in account is not the expected one. Refusing."
    info = None
    for cand in [SYMBOL] + [c for c in ("XAUUSD", "XAUUSDm") if c != SYMBOL]:
        i = mt5.symbol_info(cand)
        if i is not None and mt5.symbol_select(cand, True):
            SYMBOL, info = cand, i
            break
    if info is None:
        mt5_shutdown()
        return False, "Gold symbol (XAUUSD / XAUUSDm) not found at your broker."
    point = info.point or 0.01
    # 1 pip = 0.10 price units for gold (XAUUSD), consistent regardless of broker quoting
    DIST["sl"] = SL_PIPS * 0.10
    DIST["tp"] = TP_PIPS * 0.10
    return True, f"Connected to DEMO account {acc.login}"


def try_connect():
    ok, msg = connect()
    state["connected"] = ok
    state["last_try"] = time.time()
    state["msg"] = msg
    return ok


def my_positions():
    return [p for p in (mt5.positions_get(symbol=SYMBOL) or []) if p.magic == MAGIC]


def filling_mode():
    info = mt5.symbol_info(SYMBOL)
    fm = info.filling_mode if info else 0
    if fm & 2:
        return mt5.ORDER_FILLING_IOC
    if fm & 1:
        return mt5.ORDER_FILLING_FOK
    return mt5.ORDER_FILLING_RETURN


def field(bar, name):
    # copy_rates_* returns a numpy structured array (bar["close"]); also accept attribute-style rows
    try:
        return float(bar[name])
    except (TypeError, IndexError, ValueError):
        return float(getattr(bar, name))


def recent_bars(n):
    bars = mt5.copy_rates_from_pos(SYMBOL, mt5.TIMEFRAME_M1, 0, n)
    return None if bars is None else list(bars)


def get_signal():
    bars = recent_bars(10)
    if not bars or len(bars) < 10:
        return "WAIT", 0
    d = field(bars[-1], "close") - field(bars[0], "close")
    conf = min(100, int(round(abs(d) / MIN_MOVE * 50)))
    if abs(d) < MIN_MOVE:
        return "WAIT", conf
    return ("BUY" if d > 0 else "SELL"), conf


def open_trade(side):
    if my_positions():  # max 1 open trade
        return
    tick = mt5.symbol_info_tick(SYMBOL)
    info = mt5.symbol_info(SYMBOL)
    if tick is None or info is None:
        return
    buy = side == "BUY"
    price = tick.ask if buy else tick.bid
    sl = round(price - DIST["sl"] if buy else price + DIST["sl"], info.digits)
    tp = round(price + DIST["tp"] if buy else price - DIST["tp"], info.digits)
    res = mt5.order_send({
        "action": mt5.TRADE_ACTION_DEAL, "symbol": SYMBOL, "volume": LOT,
        "type": mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL,
        "price": price, "sl": sl, "tp": tp, "deviation": 20, "magic": MAGIC,
        "comment": "Singular demo", "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": filling_mode(),
    })
    state["msg"] = f"{side} sent: retcode {getattr(res, 'retcode', 'n/a')}"


def close_all():
    tick = mt5.symbol_info_tick(SYMBOL)
    if tick is None:  # no tick, cannot price the close
        state["msg"] = "No tick available - could not close trade"
        return
    for p in my_positions():
        buy = p.type == mt5.POSITION_TYPE_BUY
        mt5.order_send({
            "action": mt5.TRADE_ACTION_DEAL, "symbol": SYMBOL, "volume": p.volume,
            "type": mt5.ORDER_TYPE_SELL if buy else mt5.ORDER_TYPE_BUY,
            "position": p.ticket, "price": tick.bid if buy else tick.ask,
            "deviation": 20, "magic": MAGIC, "comment": "Singular stop",
            "type_time": mt5.ORDER_TIME_GTC, "type_filling": filling_mode(),
        })


def snapshot():
    out = {"backend": "online", "status": state["status"], "msg": state["msg"],
           "connected": state["connected"], "symbol": SYMBOL, "demo": False,
           "balance": None, "equity": None, "price": None, "bid": None, "ask": None,
           "signal": "WAIT", "confidence": 0, "open_trade": None, "candles": []}
    if not state["connected"]:
        return out
    acc = mt5.account_info()
    if acc is None:
        state["connected"] = False
        out["connected"] = False
        out["msg"] = state["msg"] = "MT5 terminal not reachable"
        return out
    out["demo"] = acc.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO
    out["balance"] = float(acc.balance)
    out["equity"] = float(acc.equity)
    tick = mt5.symbol_info_tick(SYMBOL)
    if tick is not None:
        out["bid"], out["ask"], out["price"] = float(tick.bid), float(tick.ask), float(tick.bid)
    out["signal"], out["confidence"] = get_signal()
    pos = my_positions()
    if pos:
        p = pos[0]
        out["open_trade"] = {"side": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL",
                             "price": float(p.price_open), "profit": float(p.profit)}
    out["candles"] = [{"o": field(b, "open"), "h": field(b, "high"),
                       "l": field(b, "low"), "c": field(b, "close")}
                      for b in (recent_bars(30) or [])]
    return out


# ---------- background loop ----------
def loop():
    while not _stop_event.is_set():
        try:
            with lock:
                if state["status"] == "RUNNING" and state["connected"]:
                    side, _ = get_signal()
                    if side != "WAIT":
                        open_trade(side)
        except Exception as exc:  # one bad MT5 call must not kill the thread
            state["msg"] = f"loop error: {exc}"
        _stop_event.wait(LOOP_INTERVAL)


def start_loop():
    global _loop_thread
    if _loop_thread is None or not _loop_thread.is_alive():
        _stop_event.clear()
        _loop_thread = threading.Thread(target=loop, daemon=True)
        _loop_thread.start()


# ---------- routes ----------
@app.get("/status")
def status():
    with lock:
        if not state["connected"] and time.time() - state["last_try"] > RECONNECT_EVERY:
            try_connect()
        try:
            data = snapshot()
        except Exception as exc:
            data = {"backend": "online", "status": state["status"], "connected": False,
                    "msg": f"status error: {exc}", "symbol": SYMBOL, "demo": False,
                    "balance": None, "equity": None, "price": None, "signal": "WAIT",
                    "confidence": 0, "open_trade": None, "candles": []}
    return jsonify(data)


@app.post("/start")
def start():
    with lock:
        if try_connect():
            state["status"] = "RUNNING"
            state["msg"] = "Bot running (DEMO)"
        else:
            state["status"] = "STOPPED"
    return status()


@app.post("/pause")
def pause():
    with lock:
        if state["status"] == "RUNNING":
            state["status"] = "PAUSED"
            state["msg"] = "Bot paused"
    return status()


@app.post("/stop")
def stop():
    with lock:
        state["status"] = "STOPPED"
        if state["connected"]:
            try:
                close_all()
            except Exception as exc:
                state["msg"] = f"close error: {exc}"
        if state["msg"].startswith(("Bot", "Connected")) or state["msg"] == "":
            state["msg"] = "Bot stopped"
    return status()


@app.post("/shutdown")
def shutdown():
    with lock:
        state["status"] = "STOPPED"
        if state["connected"]:
            try:
                close_all()
            except Exception:
                pass
        mt5_shutdown()
        state["connected"] = False
    _stop_event.set()
    threading.Timer(0.5, lambda: os._exit(0)).start()
    return jsonify({"ok": True, "msg": "Bridge shutting down"})


# ---------- clean exit ----------
def _cleanup(*_):
    _stop_event.set()
    mt5_shutdown()


def _on_signal(signum, frame):
    _cleanup()
    sys.exit(0)


atexit.register(_cleanup)
signal.signal(signal.SIGINT, _on_signal)
signal.signal(signal.SIGTERM, _on_signal)

if __name__ == "__main__":
    with lock:
        try_connect()  # attach at startup so the Hub can show the DEMO price right away
    start_loop()
    app.run(host="127.0.0.1", port=8000, threaded=True, use_reloader=False)
