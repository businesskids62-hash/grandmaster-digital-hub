// GRANDMASTER Bot Command — pure simulation engine.
// DEMO ONLY: every number here is virtual. No broker, no network, no secrets.
export const STORAGE_KEY = "gm5:botCommand";
export const MAX_STRIKES = 10;
export const START_BALANCE = 10000;
export const LOCK_MINUTES = 30;

export const SIGNAL_DEFS = [
  { id: "btc", label: "BTC/USD", base: 64250, decimals: 0, hue: 38 },
  { id: "xau", label: "XAU/USD", base: 2352.4, decimals: 2, hue: 190 },
  { id: "gold", label: "GOLD FUT", base: 2361.8, decimals: 2, hue: 52 },
  { id: "eur", label: "EUR/USD", base: 1.0852, decimals: 4, hue: 210 },
  { id: "gbp", label: "GBP/USD", base: 1.2714, decimals: 4, hue: 280 },
  { id: "eth", label: "ETH/USD", base: 3120.5, decimals: 2, hue: 160 },
  { id: "nasdaq", label: "NAS100", base: 18240, decimals: 0, hue: 330 },
];

export const BOT_STATES = ["STOPPED", "BOOTING", "RUNNING", "PAUSED"];

const ANGER_WORDS = [
  "gussa", "ghussa", "ghusse", "angry", "anger", "furious", "fury", "rage",
  "revenge", "badla", "tilt", "tilted", "frustrated", "frustration", "mad",
  "recover loss", "loss recover", "double down", "martingale", "all in",
  "poora paisa", "sab laga", "aaj hi kamana", "aaj hi kamaana",
];
const TRADE_WORDS = [
  "trade", "trading", "buy", "sell", "order", "position", "leverage", "lot",
  "long", "short", "market", "paisa", "paise", "invest", "deposit", "withdraw",
  "real money", "asli paisa", "broker", "mt5", "signal",
];

export const GUARD_REPLIES = [
  "GENERAL, ruk jayein. Yeh strike 1/10 hai. Break lein, paani piyein — phir DEMO me baat karenge.",
  "Strike 2/10. Gusse ka trade, trade nahi hota. Screen se 5 minute door rahein, paani piyein.",
  "Strike 3/10. Main real money ki baat aage nahi badhaunga. Demo account yahin maujood hai, thande dimaag se.",
  "Strike 4/10. Ek gehri saans lein. Loss recover karne ki jaldi hi sabse bada risk hai.",
  "Strike 5/10. Aadha raasta tay ho gaya. Chai/piyo paani, phir hum DEMO journal kholeinge.",
  "Strike 6/10. Aapka dimaag abhi fight mode me hai. Trade ka faisla kal ke liye chhod dein.",
  "Strike 7/10. Main mana kar raha hoon kyunke main aapke side par hoon. Break lein, paani piyein.",
  "Strike 8/10. Do warnings baaki. Is waqt koi bhi order aapke haq me nahi hai.",
  "Strike 9/10. Aakhri warning se pehle: phone rakhein, 10 minute walk karein. DEMO kal bhi yahin hoga.",
  "Strike 10/10. Guard LOCK ho gaya. 30 minute cool-down. Paani piyein, break lein — phir sirf DEMO me baat hogi.",
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

export function defaultState() {
  const signals = {};
  for (const def of SIGNAL_DEFS) {
    signals[def.id] = {
      price: def.base,
      changePct: 0,
      strength: 50,
      history: Array.from({ length: 24 }, (_, i) => def.base * (1 + Math.sin(i / 4) * 0.002)),
    };
  }
  return {
    version: 1,
    bot: { state: "STOPPED", load: 12, boots: 0, bootStartedAt: 0, uptimeSec: 0 },
    sim: {
      seed: 20261108,
      volatility: 35,
      speedMs: 900,
      trend: 0,
      smoothing: 40,
      glow: true,
      grid: true,
      sound: true,
    },
    signals,
    account: {
      balance: START_BALANCE,
      equity: START_BALANCE,
      margin: 0,
      freeMargin: START_BALANCE,
      pnl: 0,
      peakEquity: START_BALANCE,
      drawdownPct: 0,
      open: [],
      closed: [],
    },
    guard: { strikes: 0, lockedUntil: 0, log: [] },
    chat: [
      {
        id: "seed-1",
        role: "assistant",
        kind: "assistant",
        text: "DEMO AI: Salam GENERAL! Bot Command Center tayyar hai. /help likhein ya seedha sawal poochein. Sab kuch virtual hai — real money ka koi rasta yahan nahi.",
        at: 0,
      },
    ],
  };
}

export function sanitize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== "object") return base;
  const out = base;
  if (raw.bot && typeof raw.bot === "object") {
    out.bot.state = BOT_STATES.includes(raw.bot.state) ? raw.bot.state : "STOPPED";
    out.bot.load = clamp(num(raw.bot.load, 12), 0, 100);
    out.bot.boots = clamp(Math.round(num(raw.bot.boots, 0)), 0, 9999);
    out.bot.bootStartedAt = num(raw.bot.bootStartedAt, 0);
    out.bot.uptimeSec = clamp(num(raw.bot.uptimeSec, 0), 0, 1e7);
  }
  if (raw.sim && typeof raw.sim === "object") {
    out.sim.seed = Math.round(num(raw.sim.seed, base.sim.seed)) >>> 0;
    out.sim.volatility = clamp(num(raw.sim.volatility, 35), 0, 100);
    out.sim.speedMs = clamp(num(raw.sim.speedMs, 900), 200, 4000);
    out.sim.trend = [-1, 0, 1].includes(Number(raw.sim.trend)) ? Number(raw.sim.trend) : 0;
    out.sim.smoothing = clamp(num(raw.sim.smoothing, 40), 0, 100);
    out.sim.glow = raw.sim.glow !== false;
    out.sim.grid = raw.sim.grid !== false;
    out.sim.sound = raw.sim.sound !== false;
  }
  if (raw.signals && typeof raw.signals === "object") {
    for (const def of SIGNAL_DEFS) {
      const s = raw.signals[def.id];
      if (!s || typeof s !== "object") continue;
      const price = clamp(num(s.price, def.base), def.base * 0.2, def.base * 5);
      out.signals[def.id] = {
        price,
        changePct: clamp(num(s.changePct, 0), -50, 50),
        strength: clamp(num(s.strength, 50), 0, 100),
        history: Array.isArray(s.history)
          ? s.history.slice(-40).map((v) => clamp(num(v, price), def.base * 0.2, def.base * 5))
          : out.signals[def.id].history,
      };
      if (out.signals[def.id].history.length < 2) {
        out.signals[def.id].history = [price, price];
      }
    }
  }
  if (raw.account && typeof raw.account === "object") {
    const a = raw.account;
    out.account.balance = clamp(num(a.balance, START_BALANCE), -1e6, 1e8);
    out.account.peakEquity = clamp(num(a.peakEquity, START_BALANCE), 1, 1e8);
    out.account.open = Array.isArray(a.open)
      ? a.open.slice(0, 6).filter((t) => t && SIGNAL_DEFS.some((d) => d.id === t.symbol)).map((t) => ({
          id: String(t.id).slice(0, 24),
          symbol: t.symbol,
          side: t.side === "SELL" ? "SELL" : "BUY",
          entry: clamp(num(t.entry, 1), 0.0001, 1e7),
          units: clamp(num(t.units, 0.01), 0.001, 10),
          ticksLeft: clamp(Math.round(num(t.ticksLeft, 6)), 1, 60),
        }))
      : [];
    out.account.closed = Array.isArray(a.closed)
      ? a.closed.slice(0, 50).filter((t) => t && typeof t === "object").map((t) => ({
          id: String(t.id).slice(0, 24),
          symbol: String(t.symbol).slice(0, 12),
          side: t.side === "SELL" ? "SELL" : "BUY",
          pnl: clamp(num(t.pnl, 0), -1e6, 1e6),
        }))
      : [];
  }
  if (raw.guard && typeof raw.guard === "object") {
    out.guard.strikes = clamp(Math.round(num(raw.guard.strikes, 0)), 0, MAX_STRIKES);
    out.guard.lockedUntil = num(raw.guard.lockedUntil, 0);
    out.guard.log = Array.isArray(raw.guard.log)
      ? raw.guard.log.slice(-30).map((g) => ({
          at: num(g && g.at, 0),
          strike: clamp(Math.round(num(g && g.strike, 0)), 0, MAX_STRIKES),
          text: String((g && g.text) || "").slice(0, 160),
        }))
      : [];
  }
  if (Array.isArray(raw.chat)) {
    out.chat = raw.chat.slice(-80).filter((m) => m && typeof m === "object").map((m, i) => ({
      id: String(m.id || `m${i}`).slice(0, 32),
      role: m.role === "user" ? "user" : "assistant",
      kind: ["user", "assistant", "guard"].includes(m.kind) ? m.kind : m.role === "user" ? "user" : "assistant",
      text: String(m.text || "").slice(0, 1200),
      at: num(m.at, 0),
    }));
    if (!out.chat.length) out.chat = base.chat;
  }
  recomputeAccount(out);
  return out;
}

export function loadState(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultState();
  }
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function recomputeAccount(state) {
  const a = state.account;
  let openPnl = 0;
  let margin = 0;
  for (const t of a.open) {
    const price = state.signals[t.symbol]?.price ?? t.entry;
    openPnl += (price - t.entry) * t.units * (t.side === "BUY" ? 1 : -1);
    margin += price * t.units * 0.05;
  }
  a.equity = a.balance + openPnl;
  a.margin = margin;
  a.freeMargin = a.equity - margin;
  a.pnl = a.equity - START_BALANCE;
  a.peakEquity = Math.max(a.peakEquity, a.equity);
  a.drawdownPct = a.peakEquity > 0 ? clamp(((a.peakEquity - a.equity) / a.peakEquity) * 100, 0, 100) : 0;
  return state;
}

export function tickSignals(state, rng) {
  const vol = state.sim.volatility / 100;
  const smooth = state.sim.smoothing / 100;
  for (const def of SIGNAL_DEFS) {
    const s = state.signals[def.id];
    const drift = state.sim.trend * 0.0006 + (rng() - 0.5) * vol * 0.012;
    const next = clamp(s.price * (1 + drift), def.base * 0.2, def.base * 5);
    const instant = ((next - s.price) / s.price) * 100;
    s.changePct = clamp(s.changePct * smooth + instant * (1 - smooth) * 6, -50, 50);
    s.strength = clamp(50 + s.changePct * 9 + (rng() - 0.5) * 8, 0, 100);
    s.price = next;
    s.history = [...s.history.slice(-39), next];
  }
  return state;
}

export function applyBotCommand(state, cmd, now = Date.now()) {
  const b = state.bot;
  const locked = state.guard.lockedUntil > now;
  if (locked && (cmd === "START" || cmd === "REBOOT")) {
    return { state, event: "GUARD_LOCKED", ok: false };
  }
  switch (cmd) {
    case "REBOOT":
      b.state = "BOOTING";
      b.bootStartedAt = now;
      b.boots += 1;
      b.load = 4;
      return { state, event: "REBOOT", ok: true };
    case "START":
      if (b.state === "RUNNING" || b.state === "BOOTING") return { state, event: "ALREADY", ok: false };
      b.state = "RUNNING";
      b.load = 46;
      return { state, event: "START", ok: true };
    case "PAUSE":
      if (b.state !== "RUNNING") return { state, event: "NOT_RUNNING", ok: false };
      b.state = "PAUSED";
      b.load = 22;
      return { state, event: "PAUSE", ok: true };
    case "STOP":
      if (b.state === "STOPPED") return { state, event: "ALREADY", ok: false };
      b.state = "STOPPED";
      b.load = 8;
      return { state, event: "STOP", ok: true };
    case "RESET": {
      const fresh = defaultState();
      fresh.sim = { ...state.sim };
      fresh.chat = state.chat;
      fresh.guard = state.guard;
      return { state: fresh, event: "RESET", ok: true };
    }
    default:
      return { state, event: "UNKNOWN", ok: false };
  }
}

export const BOOT_MS = 2400;

export function advanceBoot(state, now = Date.now()) {
  if (state.bot.state !== "BOOTING") return state;
  const t = clamp((now - state.bot.bootStartedAt) / BOOT_MS, 0, 1);
  state.bot.load = Math.round(4 + t * 60);
  if (t >= 1) {
    state.bot.state = "RUNNING";
    state.bot.load = 46;
  }
  return state;
}

export function runBotTick(state, rng, now = Date.now()) {
  const a = state.account;
  if (state.bot.state === "RUNNING") {
    state.bot.uptimeSec += Math.round(state.sim.speedMs / 1000) || 1;
    state.bot.load = clamp(state.bot.load + (rng() - 0.48) * 9, 18, 96);
    for (const t of a.open) t.ticksLeft -= 1;
    const closing = a.open.filter((t) => t.ticksLeft <= 0);
    for (const t of closing) {
      const price = state.signals[t.symbol].price;
      const pnl = (price - t.entry) * t.units * (t.side === "BUY" ? 1 : -1);
      a.balance += pnl;
      a.closed = [{ id: t.id, symbol: t.symbol, side: t.side, pnl }, ...a.closed].slice(0, 50);
    }
    a.open = a.open.filter((t) => t.ticksLeft > 0);
    if (a.open.length < 3 && rng() < 0.34) {
      const def = SIGNAL_DEFS[Math.floor(rng() * SIGNAL_DEFS.length)];
      const price = state.signals[def.id].price;
      a.open = [
        ...a.open,
        {
          id: `t${now.toString(36)}${Math.floor(rng() * 1e4)}`,
          symbol: def.id,
          side: rng() > 0.5 ? "BUY" : "SELL",
          entry: price,
          units: Number((0.01 + rng() * 0.05).toFixed(3)),
          ticksLeft: 4 + Math.floor(rng() * 10),
        },
      ];
    }
  } else if (state.bot.state === "PAUSED") {
    state.bot.load = clamp(state.bot.load + (rng() - 0.5) * 3, 14, 34);
  } else if (state.bot.state === "STOPPED") {
    state.bot.load = clamp(state.bot.load + (rng() - 0.5) * 2, 4, 16);
  }
  return recomputeAccount(state);
}

export function detectAnger(text) {
  const t = String(text || "").toLowerCase();
  return ANGER_WORDS.some((w) => t.includes(w));
}

export function detectTradeIntent(text) {
  const t = String(text || "").toLowerCase();
  return TRADE_WORDS.some((w) => t.includes(w));
}

export function guardInspect(state, text, now = Date.now()) {
  const g = state.guard;
  if (g.lockedUntil && now >= g.lockedUntil) {
    g.lockedUntil = 0;
    g.strikes = 0;
  }
  const locked = g.lockedUntil > now;
  const angryTrade = detectAnger(text) && detectTradeIntent(text);
  if (locked) {
    if (!detectTradeIntent(text)) return { state, blocked: false, reply: null };
    const mins = Math.ceil((g.lockedUntil - now) / 60000);
    return {
      state,
      blocked: true,
      reply: `DEMO AI: Guard abhi LOCKED hai (${mins} min baaki). Real ya gusse wali trade par main baat nahi karunga. Break lein, paani piyein — cool-down ke baad sirf DEMO journal khulega.`,
    };
  }
  if (!angryTrade) return { state, blocked: false, reply: null };
  g.strikes = clamp(g.strikes + 1, 0, MAX_STRIKES);
  g.log = [...g.log.slice(-29), { at: now, strike: g.strikes, text: String(text).slice(0, 160) }];
  if (g.strikes >= MAX_STRIKES) g.lockedUntil = now + LOCK_MINUTES * 60000;
  return { state, blocked: true, reply: `DEMO AI: ${GUARD_REPLIES[g.strikes - 1]}` };
}

export function parseChatCommand(text) {
  const m = String(text || "").trim().toLowerCase().match(/^\/(start|pause|stop|reset|reboot|status|help)\b/);
  return m ? m[1].toUpperCase() : null;
}

export function demoReply(state, text) {
  const t = String(text || "").toLowerCase();
  if (/help|madad/.test(t)) {
    return "DEMO AI: Commands: /start /pause /stop /reboot /reset /status. Signals, account meters aur bot sab virtual hain. Controls rail se volatility, speed aur trend live badlein. Angry-trade guard 10 strikes par 30 min lock karta hai.";
  }
  if (/status|halat|report/.test(t)) {
    const b = state.bot;
    const a = state.account;
    return `DEMO AI: Bot ${b.state} · load ${Math.round(b.load)}% · equity ${a.equity.toFixed(2)} · P/L ${a.pnl.toFixed(2)} · drawdown ${a.drawdownPct.toFixed(2)}% · open trades ${a.open.length}. Sab DEMO credits hain.`;
  }
  if (/scratch|python|bachon|kids|coding/.test(t)) {
    return "DEMO AI: Coding ke liye Teacher AI surface queue me hai. Abhi ke liye: Scratch me 'when flag clicked → forever → move 10 steps' pehla loop hai; Python me print('Salam GENERAL') pehla qadam. Bugs puzzle hain, saza nahi.";
  }
  if (/risk|drawdown|loss|nuqsan/.test(t)) {
    return "DEMO AI: Risk ka pehla usool: position size chhoti, stop-loss pehle se tay. Drawdown = peak equity se girawat. Yahan sab virtual hai — asli market me loss ka koi guarantee-wala bachao nahi hota.";
  }
  const def = SIGNAL_DEFS.find((d) => t.includes(d.id) || t.includes(d.label.toLowerCase().split("/")[0]));
  if (def) {
    const s = state.signals[def.id];
    return `DEMO AI: ${def.label} simulated price ${s.price.toFixed(def.decimals)} · momentum ${s.changePct >= 0 ? "+" : ""}${s.changePct.toFixed(2)}% · strength ${Math.round(s.strength)}/100. Yeh feed nakli hai, sirf practice ke liye.`;
  }
  return "DEMO AI: Samajh gaya GENERAL. Main is command center ka local demo assistant hoon — bot, signals aur account sab virtual. /status se halat dekhein, ya kisi signal ka naam likhein (btc, eth, nasdaq…).";
}

export function exportPayload(state) {
  return {
    exportedAt: new Date().toISOString(),
    mode: "DEMO_ONLY",
    notice: "Virtual simulation data. Not financial advice. No real funds.",
    bot: state.bot,
    sim: state.sim,
    signals: state.signals,
    account: state.account,
    guard: { strikes: state.guard.strikes, lockedUntil: state.guard.lockedUntil },
  };
}