# Grandmaster Digital Hub (DEMO ONLY - No Real Money)

Hub (`index.html`) + MT5 DEMO bridge (`bridge.py`). Symbol: XAUUSD only.
Rules: max 1 open trade, lot 0.01, SL 150 pips, TP 300 pips, no martingale, no grid.

## How to run
1. Open MT5 and log in to a **DEMO** account (Algo Trading ON).
2. `pip install -r requirements.txt`
3. `python bridge.py`                     -> backend at http://127.0.0.1:8000
4. In another terminal: `python -m http.server 5050`
5. Open http://127.0.0.1:5050/

## How it works
- `index.html` polls `http://127.0.0.1:8000/status`. If the bridge is running, it shows
  real MT5 demo data (balance, price, open trade, signal) and sends `/start`, `/pause`,
  `/stop` to the bridge.
- If the bridge is not reachable, the hub falls back to a fully local simulation.
- The bridge refuses any account that is not DEMO. If your broker names gold `XAUUSDm`,
  edit `SYMBOL` in `bridge.py`.

## API
- `GET  /status`  -> backend state, balance, equity, open trade, signal, confidence
- `POST /start`   -> connect to MT5 demo and start the bot loop
- `POST /pause`   -> pause the bot loop
- `POST /stop`    -> stop the bot and close all magic-numbered positions
- `POST /shutdown`-> shut down the bridge