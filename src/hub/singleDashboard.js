// Single Dashboard PRO MAX — pure DEMO logic. No real market data, no real
// trades, no network calls. Candles are a deterministic random walk seeded
// from the UTC date so every reload of the same day shows the same DEMO chart.

export const STORAGE_KEY = "gm5:singleDashboard";
export const CANDLE_COUNT = 48;
export const TIMELINE_CAP = 50;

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

export function seedForDate(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return Number(`${y}${m}${d}`);
}

export function buildCandles(seed, count = CANDLE_COUNT) {
  const rng = mulberry32(seed);
  const candles = [];
  let close = 4000;
  for (let i = 0; i < count; i += 1) {
    const open = close;
    close = open * (1 + (rng() - 0.5) * 0.004);
    const high = Math.max(open, close) * (1 + rng() * 0.0012);
    const low = Math.min(open, close) * (1 - rng() * 0.0012);
    const volume = 100 + Math.floor(rng() * 900);
    candles.push({ o: open, h: high, l: low, c: close, v: volume });
  }
  return candles;
}

export function vwapOf(candles) {
  if (!Array.isArray(candles) || candles.length === 0) return 0;
  let pv = 0;
  let vol = 0;
  for (const k of candles) {
    pv += k.c * k.v;
    vol += k.v;
  }
  return vol ? pv / vol : 0;
}

export function meterOf(candles) {
  if (!Array.isArray(candles) || candles.length === 0) return 50;
  const lows = candles.map((k) => k.l);
  const highs = candles.map((k) => k.h);
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const last = candles[candles.length - 1].c;
  if (max === min) return 50;
  return Math.max(0, Math.min(100, Math.round(((last - min) / (max - min)) * 100)));
}

export function fmtPrice(n) {
  return Number(n).toFixed(3);
}

export function utcClock(date = new Date()) {
  return date.toISOString().slice(11, 19);
}

export function defaultState() {
  return { missionActive: false, startedAt: null, timeline: [] };
}

export function sanitize(raw) {
  if (!raw || typeof raw !== "object") return defaultState();
  const timeline = Array.isArray(raw.timeline)
    ? raw.timeline
        .filter((s) => s && typeof s.ts === "string" && typeof s.label === "string")
        .slice(-TIMELINE_CAP)
        .map((s) => ({ ts: s.ts, label: s.label.slice(0, 120) }))
    : [];
  return {
    missionActive: raw.missionActive === true,
    startedAt: typeof raw.startedAt === "string" ? raw.startedAt : null,
    timeline,
  };
}

export function loadState(storage) {
  try {
    return sanitize(JSON.parse(storage.getItem(STORAGE_KEY)));
  } catch {
    return defaultState();
  }
}

export function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(sanitize(state)));
  } catch {
    // Private mode: the demo still works in memory.
  }
}

export function appendStep(state, label, now = new Date()) {
  const next = sanitize(state);
  next.timeline = [...next.timeline, { ts: now.toISOString(), label: String(label).slice(0, 120) }].slice(-TIMELINE_CAP);
  return next;
}

export const AGENTS = [
  { name: "SIGNAL BOT", kaam: "Demo meter se BUY/SELL/WAIT ishara deta hai." },
  { name: "RISK BOT", kaam: "Risk level Kam/Medium/Zyada batata hai." },
  { name: "GUARD BOT", kaam: "Gusse wali trading se rokta hai (10 strike guard)." },
  { name: "TELEMETRY BOT", kaam: "Browser ki real CPU/memory/latency parhta hai." },
  { name: "MEMORY BOT", kaam: "Mission steps localStorage me yaad rakhta hai." },
  { name: "TEACHER BOT", kaam: "Har demo signal ko simple Urdu me samjhata hai." },
];