// Singular Board — pure DEMO/educational logic. No real market data, no live
// trading, no network calls. The meter value is a simulated demo number; every
// signal/risk/line below is derived from it purely for teaching beginners.

export const STORAGE_KEY = "gm5:singularBoard";

export const BANDS = {
  SELL: { max: 30 },
  BUY: { min: 70 },
};

export function clampValue(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 50;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// <=30 SELL (red), >=70 BUY (green), otherwise WAIT (yellow).
export function signalFor(value) {
  const v = clampValue(value);
  if (v <= BANDS.SELL.max) return "SELL";
  if (v >= BANDS.BUY.min) return "BUY";
  return "WAIT";
}

const SIGNAL_STYLE = {
  SELL: { color: "#ff4d5e", verdict: "SELL — BECHNE KA DEMO ISHARA" },
  WAIT: { color: "#f5b83d", verdict: "WAIT — ABHI RUK JAO" },
  BUY: { color: "#3df08c", verdict: "BUY — KHAREEDNE KA DEMO ISHARA" },
};

// Extreme demo readings = Zyada risk; a calm WAIT = Kam risk; otherwise Medium.
export function riskFor(value) {
  const v = clampValue(value);
  if (v <= 10 || v >= 90) return { level: "HIGH", urdu: "Zyada", color: "#ff4d5e" };
  if (signalFor(v) === "WAIT") return { level: "LOW", urdu: "Kam", color: "#3df08c" };
  return { level: "MEDIUM", urdu: "Medium", color: "#f5b83d" };
}

const BOT_LINES = {
  SELL: [
    "Aaj market neeche ja raha hai, bechne ka demo ishara hai.",
    "Pressure zyada hai, abhi khareedna avoid karo (DEMO).",
  ],
  WAIT: [
    "Aaj market slow hai, ruk jao.",
    "Clear signal nahi hai, sabr karo aur seekhte raho.",
  ],
  BUY: [
    "Aaj market upar ja raha hai, khareedne ka demo ishara hai.",
    "Momentum acha hai, pehle seekho phir DEMO me try karo.",
  ],
};

export function botLineFor(value) {
  const v = clampValue(value);
  const lines = BOT_LINES[signalFor(v)];
  return lines[v % lines.length];
}

export function classifyMeter(value) {
  const v = clampValue(value);
  const signal = signalFor(v);
  const style = SIGNAL_STYLE[signal];
  const risk = riskFor(v);
  return {
    value: v,
    signal,
    color: style.color,
    verdict: style.verdict,
    riskLevel: risk.level,
    riskUrdu: risk.urdu,
    riskColor: risk.color,
    botLine: botLineFor(v),
  };
}

export function defaultState() {
  return { value: 50 };
}

export function sanitize(raw) {
  if (!raw || typeof raw !== "object") return defaultState();
  return { value: clampValue(raw.value) };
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
    // Storage may be unavailable (private mode); the demo still works in-memory.
  }
}

export function randomValue(rng = Math.random) {
  return Math.floor(rng() * 101);
}