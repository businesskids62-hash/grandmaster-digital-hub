# 👑 Grandmaster MT5 Auto Trading Bot — Exness Global

DEMO pehle, REAL baad mein (`GO REAL` command se).  
Credentials kabhi hardcode nahi hain — sab `.env` se le jata hai.

## 1. Setup

### a) MT5 Exness Demo account ke liye `.env` bharo
`d:\Grandmaster_Digital_Hub\.env` file mein ye values dalein (apne Exness MT5 Demo account ki):

```
MT5_MODE=demo
MT5_DEMO_LOGIN=12345678
MT5_DEMO_PASSWORD=apna_password
MT5_DEMO_SERVER=Exness-MT5Demo  # ya apna Exness server
MT5_REAL_LOGIN=
MT5_REAL_PASSWORD=
MT5_REAL_SERVER=
MT5_TERMINAL_PATH=   # (optional) terminal64.exe ka full path
```

### b) Dependencies install karein
```powershell
cd d:\Grandmaster_Digital_Hub
pip install -r requirements.txt
```

### c) Bot chalein
```powershell
python mt5_trading_bot.py
```
Dashboard kholein: **http://127.0.0.1:5050**

---

## 2. Dashboard Controls

| Button | Kaam |
|--------|------|
| 🛑 EMERGENCY STOP | Sab khuli trade turant band + bot STOP |
| AUTO TRADING: ON/OFF | Nayi trade khole ya nahi (khuili trades rehengi) |
| AUTO STOP: ON/OFF | Profit/loss target pe auto-stop |
| Target box | $5 ya $10 profit/loss target set karein |

Default: AUTO TRADING = OFF, AUTO STOP = ON, Target = $5, Mode = SIRF 1 PAIR (XAU/USD).

---

## 3. Commands (dashboard ke input box mein likhein)

| Command | Kaam |
|---------|------|
| `/start` | Bot start kare, auto trading ON |
| `/stop` | Sab trade band karke bot roke |
| `/pause` | Nayi trade na khole (khuili trades rehengi) |
| `/reset` | Balance aur history reset kare |
| `/status` | Equity, P/L, open trades, har pair ki real price |
| `/help` | Sab commands dikhaye |
| `only trade XAU/USD` | Sirf GOLD par kaam kare (default) |
| `only trade BTC/USD` | Sirf BTC par kaam kare |
| `TRADE ALL` | Meri ijazat se sab pairs par ek sath trade |
| `GO REAL` | Real account par switch kare (pehle sirf DEMO) |

---

## 4. Pairs jo follow karega
XAU/USD (GOLD), BTC/USD, ETH/USD, GBP/USD, EUR/USD, USD/JPY, NASDAQ  
Har pair ka: **Real Price | Momentum % | Strength /100**

---

## 5. Risk Rules (pakke)
- Lot Size = **0.01** hi hoga (bara lot nahi)
- Mode 2: ek waqt mein sirf 1 trade | Mode 1: har pair par max 1 trade
- Har trade: Stop Loss = **$5**, Take Profit = **$5**
- Total profit target ($5) hit → sab trade band + bot STOP
- Total loss (-$5) hit → sab trade band + bot STOP
- Din mein dobara trade tabhi jab `/start` likho

---

## 6. DEMO vs REAL
- Default **DEMO** hota hai.
- `GO REAL` likhne ke baad hi real MT5 account par jayega (`.env` mein REAL credentials hone chahiye).
- Phir `/start` dabayein real trading ke liye.

---

## 7. File
- `mt5_trading_bot.py` — main bot (MT5 connect + trading + Flask dashboard)
- `dashboard.html` — dashboard UI
- `bot_state.json` — state persist (auto)
- `bot.log` — logs
- `.env` — credentials (yahan hi dalein)

---

⚠️ **DISCLAIMER:** Ye educational/trading tool hai. Real trading mein paisa dube ka risk hota hai. Pehle DEMO par parikhein, phir hi REAL par jayein. Koi profit ki guarantee nahi.
