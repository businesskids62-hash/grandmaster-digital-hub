#!/usr/bin/env python3
# =============================================================================
# Grandmaster Digital Hub — MT5 / Exness Global Auto Trading Bot
# =============================================================================
# DEMO by default. Switch to REAL only with the GO REAL command.
# All credentials come from .env — NEVER hardcoded.
#
# Requirements:  pip install metatrader5 flask python-dotenv requests
# Run:           python mt5_trading_bot.py
# Dashboard:     http://127.0.0.1:5050
# =============================================================================

import os
import sys
import json
import time
import math
import threading
import datetime as dt
from pathlib import Path

from dotenv import load_dotenv
load_dotenv()

import MetaTrader5 as mt5
from flask import Flask, request, jsonify, render_template_string

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "bot_state.json"
LOG_FILE = BASE_DIR / "bot.log"
STATE_LOCK = threading.Lock()

def env_str(key, default=""):
    return os.environ.get(key, default) or default

def env_int(key, default=0):
    try:
        return int(os.environ.get(key, default) or default)
    except Exception:
        return default

def env_float(key, default=0.0):
    try:
        return float(os.environ.get(key, default) or default)
    except Exception:
        return default

def env_bool(key, default=False):
    return os.environ.get(key, default, "").strip().lower() in ("1", "true", "yes", "on")

MT5_MODE = env_str("MT5_MODE", "demo")
MT5_DEMO_LOGIN = env_int("MT5_DEMO_LOGIN", 0)
MT5_DEMO_PASSWORD = env_str("MT5_DEMO_PASSWORD", "")
MT5_DEMO_SERVER = env_str("MT5_DEMO_SERVER", "")
MT5_REAL_LOGIN = env_int("MT5_REAL_LOGIN", 0)
MT5_REAL_PASSWORD = env_str("MT5_REAL_PASSWORD", "")
MT5_REAL_SERVER = env_str("MT5_REAL_SERVER", "")
MT5_TERMINAL_PATH = env_str("MT5_TERMINAL_PATH", "")

AUTO_TRADING_DEFAULT = env_str("AUTO_TRADING_DEFAULT", "off").lower() == "on"
AUTO_STOP_DEFAULT = env_str("AUTO_STOP_DEFAULT", "on").lower() == "on"
PROFIT_TARGET_DEFAULT = env_float("PROFIT_TARGET_DEFAULT", 5.0)

LOT_SIZE = 0.01
SL_USD = 5.0
TP_USD = 5.0
DEFAULT_PROFIT_TARGET = PROFIT_TARGET_DEFAULT
DEFAULT_LOSS_TARGET = -abs(PROFIT_TARGET_DEFAULT)

MOMENTUM_CANDLES = 20
MOMENTUM_TIMEFRAME = mt5.TIMEFRAME_M1

PAIR_SYMBOLS = {
    "XAU/USD": ["XAUUSDm", "XAUUSD", "XAUUSD.e", "XAUUSD.x", "GOLD"],
    "BTC/USD": ["BTCUSDm", "BTCUSD", "BTCUSD.e", "BTCUSD.x"],
    "ETH/USD": ["ETHUSDm", "ETHUSD", "ETHUSD.e", "ETHUSD.x"],
    "GBP/USD": ["GBPUSDm", "GBPUSD", "GBPUSD.e", "GBPUSD.x"],
    "EUR/USD": ["EURUSDm", "EURUSD", "EURUSD.e", "EURUSD.x"],
    "USD/JPY": ["USDJPYm", "USDJPY", "USDJPY.e", "USDJPY.x"],
    "NASDAQ":  ["NAS100m", "NAS100", "NAS100.e", "NAS100.x", "USTEC", "NASDAQ100"],
}
ALL_PAIRS = list(PAIR_SYMBOLS.keys())
DEFAULT_PAIR = "XAU/USD"
LOG_PREFIX = "[MT5-BOT]"

def log(message, level="INFO"):
    ts = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    line = f"{LOG_PREFIX} [{level}] {ts} {message}"
    print(line, flush=True)
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    except Exception:
        pass
def _empty_state():
    return {
        "version": 1,
        "updated_at": None,
        "demo_mode": True,
        "connected": False,
        "connect_reason": None,
        "account": None,
        "mode": "single",
        "selected_pair": DEFAULT_PAIR,
        "auto_trading": AUTO_TRADING_DEFAULT,
        "auto_stop": AUTO_STOP_DEFAULT,
        "profit_target": DEFAULT_PROFIT_TARGET,
        "stopped": False,
        "stop_reason": None,
        "emergency_stop": False,
        "equity": 0.0,
        "balance": 0.0,
        "total_pl": 0.0,
        "open_trades_count": 0,
        "prices": {p: None for p in ALL_PAIRS},
        "momentum": {p: 0.0 for p in ALL_PAIRS},
        "strength": {p: 0 for p in ALL_PAIRS},
        "positions": [],
        "trade_log": [],
        "last_error": None,
        "commands": [],
    }

def state_get():
    with STATE_LOCK:
        return json.loads(json.dumps(STATE))

def state_set(**kwargs):
    global STATE
    with STATE_LOCK:
        STATE.update(kwargs)
        STATE["updated_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
        _persist()

def state_update_positions(positions):
    global STATE
    with STATE_LOCK:
        STATE["positions"] = positions
        STATE["open_trades_count"] = len(positions)
        STATE["total_pl"] = round(sum(float(p.get("profit", 0.0)) for p in positions), 2)
        STATE["updated_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
        _persist()

def _persist():
    try:
        with open(STATE_FILE, "w", encoding="utf-8") as fh:
            json.dump(STATE, fh, ensure_ascii=False, indent=2, default=str)
    except Exception as e:
        log(f"persist failed: {e}", "ERROR")

STATE = _empty_state()

def _load_persisted():
    global STATE
    try:
        if STATE_FILE.exists():
            with open(STATE_FILE, "r", encoding="utf-8") as fh:
                saved = json.load(fh)
            if isinstance(saved, dict):
                STATE = saved
                log("Loaded persisted bot state.")
    except Exception as e:
        log(f"Could not load persisted state: {e}", "WARN")

def _add_command(cmd, note=""):
    global STATE
    with STATE_LOCK:
        entry = {"t": dt.datetime.now(dt.timezone.utc).isoformat(), "cmd": cmd, "note": note}
        STATE["commands"].insert(0, entry)
        STATE["commands"] = STATE["commands"][:200]
        STATE["updated_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
        _persist()

def _add_trade_log(action, pair="", ticket=None, price=None, pl=None, note=""):
    global STATE
    with STATE_LOCK:
        entry = {"t": dt.datetime.now(dt.timezone.utc).isoformat(), "action": action,
                 "pair": pair, "ticket": ticket, "price": price, "pl": pl, "note": note}
        STATE["trade_log"].insert(0, entry)
        STATE["trade_log"] = STATE["trade_log"][:300]
        STATE["updated_at"] = dt.datetime.now(dt.timezone.utc).isoformat()
        _persist()

_load_persisted()

# =============================================================================
# MT5 connection
# =============================================================================
MT5_INITIALIZED = False
MT5_LOGGED_IN = False

def _mt5_credentials_for_mode(mode):
    if mode == "real":
        return MT5_REAL_LOGIN, MT5_REAL_PASSWORD, MT5_REAL_SERVER
    return MT5_DEMO_LOGIN, MT5_DEMO_PASSWORD, MT5_DEMO_SERVER

def mt5_connect():
    """Initialize MT5 and login to Exness account. Returns (ok, reason)."""
    global MT5_INITIALIZED, MT5_LOGGED_IN
    if mt5 is None:
        return False, "MetaTrader5 package not installed"

    login, password, server = _mt5_credentials_for_mode(MT5_MODE)
    mode_label = "REAL" if MT5_MODE == "real" else "DEMO"

    if not login or not password or not server:
        return False, f"{mode_label} MT5 credentials not set in .env (LOGIN/PASSWORD/SERVER)"

    try:
        started = mt5.initialize(path=MT5_TERMINAL_PATH or None)
    except Exception as e:
        return False, f"mt5.initialize failed: {e}"

    if not started:
        err = mt5.last_error()
        MT5_INITIALIZED = False
        return False, f"mt5.initialize returned False (error={err})"

    MT5_INITIALIZED = True

    try:
        ok = mt5.login(login=login, password=password, server=server)
    except Exception as e:
        MT5_LOGGED_IN = False
        return False, f"mt5.login exception: {e}"

    if not ok:
        MT5_LOGGED_IN = False
        err = mt5.last_error()
        return False, f"mt5.login returned False (error={err})"

    MT5_LOGGED_IN = True
    return True, None

def mt5_disconnect():
    global MT5_INITIALIZED, MT5_LOGGED_IN
    try:
        if MT5_INITIALIZED:
            mt5.shutdown()
    except Exception:
        pass
    MT5_INITIALIZED = False
    MT5_LOGGED_IN = False

def mt5_ensure_connected():
    if not MT5_INITIALIZED or not MT5_LOGGED_IN:
        ok, reason = mt5_connect()
        if not ok:
            return False, reason
    try:
        if mt5.account_info() is None:
            ok, reason = mt5_connect()
            if not ok:
                return False, reason
    except Exception:
        ok, reason = mt5_connect()
        if not ok:
            return False, reason
    return True, None

def mt5_account_snapshot():
    try:
        info = mt5.account_info()
        if info is None:
            return None
        return {
            "login": getattr(info, "login", None),
            "trade_mode": getattr(info, "trade_mode", None),
            "trade_allowed": getattr(info, "trade_allowed", None),
            "balance": float(getattr(info, "balance", 0.0) or 0.0),
            "equity": float(getattr(info, "equity", 0.0) or 0.0),
            "profit": float(getattr(info, "profit", 0.0) or 0.0),
            "currency": getattr(info, "currency", "USD"),
            "server": getattr(info, "server", ""),
            "name": getattr(info, "name", ""),
        }
    except Exception as e:
        log(f"account_snapshot error: {e}", "WARN")
        return None

# =============================================================================
# Symbol resolution
# =============================================================================
_SYMBOL_CACHE = {}

def resolve_symbol(pair_name):
    """Return the first available MT5 symbol name for a display pair."""
    if pair_name in _SYMBOL_CACHE:
        return _SYMBOL_CACHE[pair_name]
    candidates = PAIR_SYMBOLS.get(pair_name, [pair_name])
    found = None
    try:
        for name in candidates:
            try:
                if mt5.symbol_info(name) is not None:
                    found = name
                    break
            except Exception:
                continue
    except Exception:
        found = None
    _SYMBOL_CACHE[pair_name] = found
    return found

def symbol_tick(symbol):
    try:
        return mt5.symbol_info_tick(symbol)
    except Exception:
        return None

def symbol_info(symbol):
    try:
        return mt5.symbol_info(symbol)
    except Exception:
        return None

def select_symbol(symbol):
    try:
        return mt5.symbol_select(symbol, True)
    except Exception:
        return False

# =============================================================================
# Price / momentum / strength
# =============================================================================
def get_pair_price(pair_name):
    symbol = resolve_symbol(pair_name)
    if not symbol:
        return None
    select_symbol(symbol)
    tick = symbol_tick(symbol)
    if tick is None:
        return None
    bid = float(getattr(tick, "bid", 0) or 0)
    ask = float(getattr(tick, "ask", 0) or 0)
    if bid <= 0 and ask <= 0:
        return None
    price = bid if bid > 0 else ask
    return {"symbol": symbol, "bid": bid, "ask": ask, "price": price,
            "time": getattr(tick, "time", None)}

def get_momentum_and_strength(pair_name):
    symbol = resolve_symbol(pair_name)
    if not symbol:
        return 0.0, 0
    select_symbol(symbol)
    try:
        rates = mt5.copy_rates_from_pos(symbol, MOMENTUM_TIMEFRAME, 0, MOMENTUM_CANDLES + 5)
    except Exception:
        rates = None
    if rates is None or len(rates) < MOMENTUM_CANDLES + 2:
        return 0.0, 0
    try:
        closes = [float(r[4]) for r in rates]
    except Exception:
        return 0.0, 0
    now_price = closes[-1]
    old_price = closes[-MOMENTUM_CANDLES - 1]
    if old_price == 0:
        return 0.0, 0
    momentum_pct = ((now_price - old_price) / old_price) * 100.0
    strength = int(min(100, max(0, abs(momentum_pct) / 0.5 * 100)))
    return round(momentum_pct, 4), strength

# =============================================================================
# SL / TP calculation from USD risk (real live price based)
# =============================================================================
def price_distance_for_usd(symbol, usd_amount, order_type):
    """Return price distance (in price units) for a given USD risk on 0.01 lot."""
    info = symbol_info(symbol)
    if info is None:
        return None
    point = float(getattr(info, "point", 0) or 0)
    tick_value = float(getattr(info, "trade_tick_value", 0) or 0)
    tick_size = float(getattr(info, "trade_tick_size", 0) or 0)
    if point <= 0 or tick_value <= 0:
        return None
    profit_per_point = tick_value * LOT_SIZE
    if profit_per_point <= 0:
        return None
    points_needed = usd_amount / profit_per_point
    distance = points_needed * point
    min_dist = float(getattr(info, "trade_stops_level", 0) or 0)
    if min_dist > 0:
        min_dist_price = min_dist * point
        if distance < min_dist_price:
            distance = min_dist_price
    return distance

def sl_tp_prices(symbol, order_type, open_price):
    """Return (sl, tp) price levels for SL_USD / TP_USD."""
    sl_dist = price_distance_for_usd(symbol, SL_USD, order_type)
    tp_dist = price_distance_for_usd(symbol, TP_USD, order_type)
    if sl_dist is None or tp_dist is None:
        return None, None
    if order_type == mt5.ORDER_TYPE_BUY:
        sl = round(open_price - sl_dist, 6)
        tp = round(open_price + tp_dist, 6)
    else:
        sl = round(open_price + sl_dist, 6)
        tp = round(open_price - tp_dist, 6)
    return sl, tp

# =============================================================================
# Order open / close
# =============================================================================
def position_exists_for_pair(pair_name):
    symbol = resolve_symbol(pair_name)
    if not symbol:
        return False
    try:
        positions = mt5.positions_get(symbol=symbol)
    except Exception:
        positions = None
    if positions is None:
        return False
    return len(positions) > 0

def open_trade(pair_name, order_type):
    """Open a 0.01 lot trade with SL=$5 / TP=$5. Returns (ok, ticket, reason)."""
    ok, reason = mt5_ensure_connected()
    if not ok:
        return False, None, reason

    symbol = resolve_symbol(pair_name)
    if not symbol:
        return False, None, f"No MT5 symbol found for {pair_name}"

    if position_exists_for_pair(pair_name):
        return False, None, f"Already an open position on {pair_name}"

    select_symbol(symbol)
    tick = symbol_tick(symbol)
    if tick is None:
        return False, None, f"No live tick for {symbol}"

    price = float(tick.ask) if order_type == mt5.ORDER_TYPE_BUY else float(tick.bid)
    if price <= 0:
        return False, None, f"Invalid price for {symbol}"

    sl, tp = sl_tp_prices(symbol, order_type, price)
    if sl is None or tp is None:
        return False, None, f"Could not compute SL/TP for {symbol}"

    request = {
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": symbol,
        "volume": LOT_SIZE,
        "type": order_type,
        "price": price,
        "sl": sl,
        "tp": tp,
        "deviation": 20,
        "magic": 123456,
        "comment": "Grandmaster Bot",
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": mt5.ORDER_FILLING_IOC,
    }

    try:
        result = mt5.order_send(request)
    except Exception as e:
        return False, None, f"order_send exception: {e}"

    if result is None:
        return False, None, f"order_send returned None (error={mt5.last_error()})"

    if result.retcode != mt5.TRADE_RETCODE_DONE:
        return False, None, f"order_send failed retcode={result.retcode} ({getattr(result,'comment','')})"

    ticket = int(getattr(result, "order", 0) or getattr(result, "deal", 0) or 0)
    _add_trade_log("OPEN", pair_name, ticket, price, None,
                   f"{'BUY' if order_type==mt5.ORDER_TYPE_BUY else 'SELL'} SL=${SL_USD} TP=${TP_USD}")
    log(f"Opened {pair_name} {'BUY' if order_type==mt5.ORDER_TYPE_BUY else 'SELL'} "
        f"lot={LOT_SIZE} price={price} sl={sl} tp={tp} ticket={ticket}")
    return True, ticket, None

def close_position(ticket):
    """Close a specific position by ticket."""
    ok, reason = mt5_ensure_connected()
    if not ok:
        return False, reason
    try:
        positions = mt5.positions_get()
    except Exception:
        positions = None
    if positions is None:
        return False, "Could not read positions"
    target = None
    for pos in positions:
        if int(getattr(pos, "ticket", 0)) == ticket:
            target = pos
            break
    if target is None:
        return False, "Position not found"
    symbol = getattr(target, "symbol", None)
    pos_type = int(getattr(target, "type", 0))
    volume = float(getattr(target, "volume", 0.0) or 0.0)
    close_type = mt5.ORDER_TYPE_SELL if pos_type == mt5.ORDER_TYPE_BUY else mt5.ORDER_TYPE_BUY
    tick = symbol_tick(symbol)
    if tick is None:
        return False, "No tick for close"
    price = float(tick.bid) if close_type == mt5.ORDER_TYPE_SELL else float(tick.ask)
    request = {
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": symbol,
        "volume": volume,
        "type": close_type,
        "position": ticket,
        "price": price,
        "deviation": 20,
        "magic": 123456,
        "comment": "Grandmaster Bot Close",
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": mt5.ORDER_FILLING_IOC,
    }
    try:
        result = mt5.order_send(request)
    except Exception as e:
        return False, f"close exception: {e}"
    if result is None or result.retcode != mt5.TRADE_RETCODE_DONE:
        err = mt5.last_error()
        comment = getattr(result, "comment", "") if result else ""
        return False, f"close failed retcode={getattr(result,'retcode',None)} ({comment}) err={err}"
    pl = float(getattr(target, "profit", 0.0) or 0.0)
    _add_trade_log("CLOSE", getattr(target, "symbol", ""), ticket, price, pl, "Manual/Rule close")
    log(f"Closed ticket={ticket} symbol={symbol} pl={pl}")
    return True, None

def close_all_positions():
    """Close every open position. Returns (closed_count, errors)."""
    ok, reason = mt5_ensure_connected()
    if not ok:
        return 0, [reason]
    try:
        positions = mt5.positions_get() or []
    except Exception:
        positions = []
    closed = 0
    errors = []
    for pos in list(positions):
        ticket = int(getattr(pos, "ticket", 0))
        suc, err = close_position(ticket)
        if suc:
            closed += 1
        else:
            errors.append(f"ticket {ticket}: {err}")
    return closed, errors

def fetch_positions():
    """Return list of open position dicts (normalized)."""
    ok, reason = mt5_ensure_connected()
    if not ok:
        return []
    try:
        positions = mt5.positions_get() or []
    except Exception:
        return []
    out = []
    for pos in positions:
        out.append({
            "ticket": int(getattr(pos, "ticket", 0)),
            "symbol": getattr(pos, "symbol", ""),
            "type": "BUY" if int(getattr(pos, "type", 0)) == mt5.ORDER_TYPE_BUY else "SELL",
            "volume": float(getattr(pos, "volume", 0.0) or 0.0),
            "open_price": float(getattr(pos, "price_open", 0.0) or 0.0),
            "current_price": float(getattr(pos, "price_current", 0.0) or 0.0),
            "profit": float(getattr(pos, "profit", 0.0) or 0.0),
        })
    return out

# =============================================================================
# Trading loop
# =============================================================================
TRADING_THREAD = None
TRADING_STOP = threading.Event()
LAST_TRADE_AT = {}

def _pair_from_symbol(symbol):
    for pair, candidates in PAIR_SYMBOLS.items():
        if symbol in candidates:
            return pair
    return symbol

def _direction_from_momentum(momentum_pct):
    if momentum_pct > 0.05:
        return mt5.ORDER_TYPE_BUY
    if momentum_pct < -0.05:
        return mt5.ORDER_TYPE_SELL
    return None

def _allowed_pairs():
    st = state_get()
    if st.get("mode") == "all":
        return list(ALL_PAIRS)
    return [st.get("selected_pair", DEFAULT_PAIR)]

def _max_open_per_pair():
    return 1

def _can_open_new_trade():
    st = state_get()
    if st.get("emergency_stop"):
        return False
    if not st.get("auto_trading"):
        return False
    if st.get("stopped"):
        return False
    return True

def _check_auto_stop():
    st = state_get()
    if not st.get("auto_stop"):
        return
    target = float(st.get("profit_target", DEFAULT_PROFIT_TARGET))
    total_pl = float(st.get("total_pl", 0.0))
    if total_pl >= target:
        log(f"AUTO STOP: total profit ${total_pl} >= target ${target}. Closing all.")
        close_all_positions()
        state_set(stopped=True, stop_reason=f"Profit target +${target} hit", auto_trading=False,
                  emergency_stop=True)
        _add_command("AUTO STOP", f"Profit +${target:.2f} hit — all trades closed, bot stopped")
        return
    if total_pl <= -abs(target):
        log(f"AUTO STOP: total loss ${total_pl} <= -${target}. Closing all.")
        close_all_positions()
        state_set(stopped=True, stop_reason=f"Loss target -${target} hit", auto_trading=False,
                  emergency_stop=True)
        _add_command("AUTO STOP", f"Loss -${target:.2f} hit — all trades closed, bot stopped")

def trading_tick():
    st = state_get()
    acct = mt5_account_snapshot()
    if acct is None:
        state_set(connected=False, connect_reason="MT5 account info unavailable")
        return
    state_set(connected=True, connect_reason=None,
              balance=acct["balance"], equity=acct["equity"],
              account=acct)

    positions = fetch_positions()
    state_update_positions(positions)

    _check_auto_stop()

    prices = {}
    momenta = {}
    strengths = {}
    for pair in ALL_PAIRS:
        px = get_pair_price(pair)
        if px:
            prices[pair] = px["price"]
        mom, strength = get_momentum_and_strength(pair)
        momenta[pair] = mom
        strengths[pair] = strength
    state_set(prices=prices, momentum=momenta, strength=strengths)

    if st.get("stopped") or st.get("emergency_stop"):
        return
    if not _can_open_new_trade():
        return

    allowed = _allowed_pairs()
    now = time.time()
    for pair in allowed:
        try:
            pos_count = 0
            for p in positions:
                if _pair_from_symbol(p.get("symbol", "")) == pair or p.get("symbol") == pair:
                    pos_count += 1
        except Exception:
            pos_count = 0
        if pos_count >= _max_open_per_pair():
            continue
        if now - LAST_TRADE_AT.get(pair, 0) < 30:
            continue
        direction = _direction_from_momentum(momenta.get(pair, 0.0))
        if direction is None:
            continue
        suc, ticket, reason = open_trade(pair, direction)
        if suc:
            LAST_TRADE_AT[pair] = now
            state_set()
        else:
            log(f"Skip open {pair}: {reason}", "WARN")

def trading_loop():
    log("Trading loop started.")
    while not TRADING_STOP.is_set():
        try:
            if not MT5_INITIALIZED or not MT5_LOGGED_IN:
                ok, reason = mt5_ensure_connected()
                if not ok:
                    state_set(connected=False, connect_reason=reason)
                    TRADING_STOP.wait(3)
                    continue
            trading_tick()
        except Exception as e:
            log(f"trading_loop error: {e}", "ERROR")
            try:
                state_set(last_error=str(e))
            except Exception:
                pass
        TRADING_STOP.wait(2)

def start_trading_loop():
    global TRADING_THREAD
    if TRADING_THREAD is not None and TRADING_THREAD.is_alive():
        return
    TRADING_STOP.clear()
    TRADING_THREAD = threading.Thread(target=trading_loop, daemon=True)
    TRADING_THREAD.start()

def stop_trading_loop():
    TRADING_STOP.set()

# =============================================================================
# Commands
# =============================================================================
def st_get():
    return state_get()

def process_command(raw_text):
    global MT5_MODE
    text = (raw_text or "").strip()
    if not text:
        return False, "Empty command"
    upper = text.upper()
    low = text.lower()

    if low == "/start":
        if st_get().get("stopped"):
            state_set(stopped=False, stop_reason=None, emergency_stop=False, auto_trading=True)
            start_trading_loop()
            _add_command("/start", "Bot restarted after stop")
            return True, "Bot STARTED. Auto trading ON. Ready to trade."
        state_set(auto_trading=True, stopped=False, stop_reason=None, emergency_stop=False)
        start_trading_loop()
        _add_command("/start", "Bot started")
        return True, "Bot STARTED. Auto trading ON."

    if low == "/stop":
        closed, errs = close_all_positions()
        state_set(auto_trading=False, stopped=True, stop_reason="User /stop", emergency_stop=True)
        stop_trading_loop()
        _add_command("/stop", f"Closed {closed} trades")
        msg = f"Bot STOPPED. Closed {closed} open trade(s)."
        if errs:
            msg += " Errors: " + "; ".join(errs)
        return True, msg

    if low == "/pause":
        state_set(auto_trading=False)
        _add_command("/pause", "New trades paused")
        return True, "PAUSED. No new trades will be opened. Open trades remain."

    if low == "/reset":
        close_all_positions()
        state_set(**_empty_state())
        state_set(demo_mode=(MT5_MODE != "real"))
        _add_command("/reset", "State reset")
        return True, "RESET. Balance/history cleared. Bot reset."

    if low == "/status":
        st = state_get()
        lines = [
            f"Connected: {'YES' if st.get('connected') else 'MT5 NOT CONNECTED'}",
            f"Mode: {'DEMO' if st.get('demo_mode') else 'REAL'} | Trade: {'ON' if st.get('auto_trading') else 'OFF'}",
            f"Auto Stop: {'ON' if st.get('auto_stop') else 'OFF'} | Target: ${st.get('profit_target', DEFAULT_PROFIT_TARGET)}",
            f"Balance: {st.get('balance',0)} | Equity: {st.get('equity',0)} | Open P/L: {st.get('total_pl',0)}",
            f"Open trades: {st.get('open_trades_count',0)}",
            f"Stopped: {'YES' if st.get('stopped') else 'NO'}",
        ]
        for pair in ALL_PAIRS:
            px = st.get("prices", {}).get(pair)
            mom = st.get("momentum", {}).get(pair, 0.0)
            strength = st.get("strength", {}).get(pair, 0)
            px_txt = f"{px:.2f}" if isinstance(px, (int, float)) else "N/A"
            lines.append(f"{pair}: {px_txt} | Momentum {mom}% | Strength {strength}/100")
        return True, "\n".join(lines)

    if low == "/help":
        help_text = (
            "Commands:\n"
            "/start   - Bot start kare (auto trading ON)\n"
            "/stop    - Saari trade band kar ke bot roko\n"
            "/pause   - Nayi trade mat kholo (khuili trades rehengi)\n"
            "/reset   - Balance aur history reset karo\n"
            "/status  - Equity, P/L, open trades, har pair ki real price\n"
            "/help    - Ye madad dikhao\n"
            "only trade XAU/USD  - Sirf GOLD par kaam kare (default)\n"
            "only trade BTC/USD  - Sirf BTC par kaam kare\n"
            "TRADE ALL  - Meri ijazat se sab pairs par ek sath trade karo\n"
            "GO REAL  - Real account par jao (pehle sirf DEMO)\n"
            "Dashboard: [ AUTO TRADING ON/OFF ] [ AUTO STOP ON/OFF ] [ 🛑 EMERGENCY STOP ]"
        )
        return True, help_text

    if upper == "GO REAL":
        if MT5_MODE == "real" and not st_get().get("demo_mode"):
            return False, "Pehle se REAL account par hain."
        rl, rp, rs = _mt5_credentials_for_mode("real")
        if not rl or not rp or not rs:
            return False, "REAL credentials not set in .env (MT5_REAL_LOGIN/PASSWORD/SERVER)"
        mt5_disconnect()
        MT5_MODE = "real"
        state_set(demo_mode=False, stopped=True, stop_reason="Switched to REAL — press /start")
        _add_command("GO REAL", "Switched to REAL account")
        mt5_connect()
        return True, "GO REAL: Real account loaded. Ab /start dabaiye REAL trading ke liye."

    if low.startswith("only trade "):
        pair = text[len("only trade "):].strip().upper()
        for key in ALL_PAIRS:
            if key.replace("/", "") == pair.replace("/", "").replace("-", ""):
                pair = key
                break
        if pair not in ALL_PAIRS:
            return False, f"Invalid pair. Options: {', '.join(ALL_PAIRS)}"
        state_set(mode="single", selected_pair=pair, auto_trading=True)
        start_trading_loop()
        _add_command("only trade", pair)
        return True, f"Mode: SIRF 1 PAIR — {pair}. Auto trading ON."

    if upper == "TRADE ALL":
        state_set(mode="all", auto_trading=True)
        start_trading_loop()
        _add_command("TRADE ALL", "All pairs enabled")
        return True, "TRADE ALL: Sab pairs par ek sath trade karne ki ijazat di gayi."

    return False, f"Samajh nahi aaya: '{text}'. /help likhaiye."

# =============================================================================
# Flask web dashboard
# =============================================================================
app = Flask(__name__)

@app.route("/")
def dashboard():
    try:
        return (BASE_DIR / "dashboard.html").read_text(encoding="utf-8")
    except Exception as e:
        return f"<h1>Dashboard file missing: {e}</h1>", 500

@app.route("/api/state")
def api_state():
    return jsonify(state_get())

@app.route("/api/positions")
def api_positions():
    return jsonify(fetch_positions())

@app.route("/api/command", methods=["POST"])
def api_command():
    data = request.get_json(silent=True) or {}
    cmd = data.get("cmd", "")
    ok, msg = process_command(cmd)
    return jsonify({"ok": ok, "msg": msg})

@app.route("/api/emergency", methods=["POST"])
def api_emergency():
    closed, errs = close_all_positions()
    state_set(auto_trading=False, stopped=True, stop_reason="EMERGENCY STOP",
              emergency_stop=True)
    stop_trading_loop()
    _add_command("EMERGENCY STOP", f"Closed {closed} trades")
    log("EMERGENCY STOP pressed", "WARN")
    return jsonify({"ok": True, "closed": closed, "errors": errs})

@app.route("/api/toggle_auto", methods=["POST"])
def api_toggle_auto():
    st = state_get()
    new_val = not bool(st.get("auto_trading"))
    state_set(auto_trading=new_val)
    if new_val:
        start_trading_loop()
    return jsonify({"ok": True, "auto_trading": new_val})

@app.route("/api/toggle_stop", methods=["POST"])
def api_toggle_stop():
    st = state_get()
    new_val = not bool(st.get("auto_stop"))
    state_set(auto_stop=new_val)
    return jsonify({"ok": True, "auto_stop": new_val})

@app.route("/api/set_target", methods=["POST"])
def api_set_target():
    data = request.get_json(silent=True) or {}
    try:
        val = float(data.get("target", DEFAULT_PROFIT_TARGET))
    except Exception:
        val = DEFAULT_PROFIT_TARGET
    if val <= 0:
        val = DEFAULT_PROFIT_TARGET
    state_set(profit_target=val)
    return jsonify({"ok": True, "profit_target": val})

@app.route("/api/set_mode", methods=["POST"])
def api_set_mode():
    data = request.get_json(silent=True) or {}
    mode = data.get("mode", "single")
    pair = data.get("pair", DEFAULT_PAIR)
    if mode not in ("single", "all"):
        mode = "single"
    state_set(mode=mode, selected_pair=pair, auto_trading=True)
    start_trading_loop()
    return jsonify({"ok": True, "mode": mode, "selected_pair": pair})

@app.route("/api/connect", methods=["POST"])
def api_connect():
    ok, reason = mt5_ensure_connected()
    acct = mt5_account_snapshot() if ok else None
    if ok:
        state_set(connected=True, connect_reason=None, account=acct,
                  balance=acct["balance"] if acct else 0.0,
                  equity=acct["equity"] if acct else 0.0)
        start_trading_loop()
    else:
        state_set(connected=False, connect_reason=reason)
    return jsonify({"ok": ok, "reason": reason, "account": acct})

# =============================================================================
# Main
# =============================================================================
if __name__ == "__main__":
    log("Starting Grandmaster MT5 Auto Trading Bot (DEMO mode by default).")
    ok, reason = mt5_ensure_connected()
    if ok:
        acct = mt5_account_snapshot()
        state_set(connected=True, connect_reason=None, account=acct,
                  balance=acct["balance"] if acct else 0.0,
                  equity=acct["equity"] if acct else 0.0)
        log(f"MT5 connected: {acct}")
    else:
        log(f"MT5 NOT CONNECTED: {reason}", "WARN")
    start_trading_loop()
    app.run(host="127.0.0.1", port=5050, debug=False, threaded=True)

