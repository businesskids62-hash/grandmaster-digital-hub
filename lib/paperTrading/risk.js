// Daily drawdown calculation. Server-side only.

export const WARNING_THRESHOLD_PCT = 7;
export const HARD_BLOCK_THRESHOLD_PCT = 10;

export function dailyDrawdownPct(startingEquity, currentEquity) {
  const start = Number(startingEquity);
  const current = Number(currentEquity);
  if (!Number.isFinite(start) || start <= 0) return 0;
  if (!Number.isFinite(current)) return 0;
  const pct = ((start - current) / start) * 100;
  return pct > 0 ? pct : 0;
}

export function riskLevelFor(ddPct) {
  const pct = Number(ddPct);
  if (!Number.isFinite(pct) || pct < WARNING_THRESHOLD_PCT) return "ok";
  if (pct < HARD_BLOCK_THRESHOLD_PCT) return "warning";
  return "hard_block";
}

export function isHardBlocked(ddPct) {
  return riskLevelFor(ddPct) === "hard_block";
}