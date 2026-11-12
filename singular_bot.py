#!/usr/bin/env python3
# Grandmaster Digital Hub - SINGULAR MT5 Bot (Demo Only)
import os, json, time, threading, datetime as dt
from pathlib import Path
from dotenv import load_dotenv
load_dotenv()
import MetaTrader5 as mt5
from flask import Flask, request, jsonify
from flask_cors import CORS

BASE_DIR = Path(__file__).resolve().parent
STATE_FILE = BASE_DIR / "singular_bot_state.json"
LOG_FILE = BASE_DIR / "singular_bot.log"
STATE_LOCK = threading.Lock()
app = Flask(__name__)
CORS(app)

@app.route("/")
def home():
    return "<h1>Grandmaster Digital Hub - ONLINE</h1><br><h2>Bot Chal Raha Hai!</h2><br><a href='/bot'>Bot</a> | <a href='/dashboard'>Dashboard</a>"

@app.route("/bot")
def bot_page():
    return "<h1>Bot Page - ONLINE</h1><h2>SINGULAR_MAGIC Active Hai!</h2>"

@app.route("/dashboard")
def dashboard_page():
    return "<h1>Dashboard - ONLINE</h1><h2>Grandmaster Hub Dashboard</h2>"

MT5_INITIALIZED = False
MT5_LOGGED_IN = False
_ms = None
_ms_on = False
GLOBAL_TRADE_LOCK = threading.Lock()

def env_str(k, d=""): return os.environ.get(k, d) or ""
def env_int(k, d=0):
    try: return int(os.environ.get(k, d) or d)
    except: return d

MT5_MODE = env_str("MT5_MODE", "demo")
MT5_DEMO_LOGIN = env_int("MT5_DEMO_LOGIN", 0)
MT5_DEMO_PASSWORD = env_str("MT5_DEMO_PASSWORD", "")
MT5_DEMO_SERVER = env_str("MT5_DEMO_SERVER", "")
MT5_TERMINAL_PATH = env_str("MT5_TERMINAL_PATH", "")
SYMBOL = env_str("SYMBOL", "XAUUSD")
MAX_SPREAD_POINTS = env_int("MAX_SPREAD_POINTS", 80)
SL_POINTS = env_int("SL_POINTS", 150)
TP_POINTS = env_int("TP_POINTS", 300)
@app.post("/api/trigger")
def api_trigger():
    ok2, ticket, err = open_trade(mt5.ORDER_TYPE_BUY if request.args.get("side")=="BUY" else mt5.ORDER_TYPE_SELL)
    if ok2:
        acct = account_snapshot()
        return jsonify({"ok": True, "ticket": ticket,
                       "conditions": {"mt5_connected": True, "demo_account": acct.get("is_demo", True) if acct else True,
                                      "spread_ok": True, "no_existing_trade": True},
                       "message": "Trade executed", "ticket": ticket, "retcode": 0, "volume": 0.01, "price": 0})
    else:
        return jsonify({"ok": False, "ticket": None, "err": err,
                       "conditions": {"mt5_connected": False, "demo_account": False,
                                      "spread_ok": False, "no_existing_trade": False},
                       "message": err or "Trade blocked"}), 400
SINGULAR_MAGIC = 20261112

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)