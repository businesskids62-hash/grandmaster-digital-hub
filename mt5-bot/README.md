# Grandmaster Digital Hub – DEMO ONLY (No Real Money)

## How to run
1. Open MT5 and log in to a **DEMO** account. Turn Algo Trading ON.
2. `pip install -r requirements.txt`
3. `python bridge.py`
4. In a new terminal: `python -m http.server 5050`
5. Open http://127.0.0.1:5050/

If the bridge is not running, the Hub shows "Bridge Offline - Showing Simulated Demo" and uses a simulated feed.

## Notes
- The bridge refuses to connect to any account that is not DEMO. No password is stored.
- Symbol: auto-detects `XAUUSD` or `XAUUSDm` (Exness). Override with env `MT5_SYMBOL`. Optional env `EXPECTED_LOGIN` refuses any other account.
- Rules: max 1 open trade, lot 0.01, SL 150 pips, TP 300 pips, no martingale, no grid.
- SL/TP distance = pips x point x 10. On brokers quoting gold with 3 decimals this is 10x smaller than on 2-decimal brokers; check the SL/TP on your first demo trade.
- Ctrl+C stops the bridge but leaves any open demo trade open (it keeps its SL/TP). Press STOP in the Hub first to close it.
