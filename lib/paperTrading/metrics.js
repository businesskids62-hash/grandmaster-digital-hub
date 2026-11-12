import { dailyDrawdownPct, riskLevelFor } from "./risk.js";

function utcDate(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export async function getPaperMetrics(db, userId) {
  const account = await db.get("SELECT * FROM paper_accounts WHERE user_id = ?", [userId]);
  if (!account) return null;
  const trades = await db.all("SELECT * FROM paper_trades WHERE user_id = ?", [userId]);
  const closed = trades.filter((t) => t.status === "closed");
  const wins = closed.filter((t) => Number(t.pnl || 0) > 0).length;
  const realizedPnl = closed.reduce((s, t) => s + Number(t.pnl || 0), 0);
  const openCount = trades.filter((t) => t.status === "open").length;
  const today = utcDate();
  const daily = await db.get("SELECT * FROM daily_equity WHERE user_id = ? AND trade_date = ?", [userId, today]);
  const tokens = await db.get("SELECT * FROM daily_tokens WHERE user_id = ? AND trade_date = ?", [userId, today]);

  const dd = daily ? dailyDrawdownPct(daily.starting_equity, account.current_equity) : 0;
  return {
    realizedPnl,
    unrealizedPnl: null, // requires trusted price feed; null means "not available"
    currentEquity: Number(account.current_equity),
    startingEquity: Number(account.starting_equity),
    dailyDrawdownPct: dd,
    riskLevel: riskLevelFor(dd),
    tradeCount: trades.length,
    openCount,
    winRate: closed.length ? wins / closed.length : null,
    tokensUsed: tokens ? Number(tokens.tokens_used) : 0,
    tokensTotal: tokens ? Number(tokens.tokens_total) : null,
    asOf: new Date().toISOString(),
  };
}

export function emptyMetrics() {
  return {
    realizedPnl: 0,
    unrealizedPnl: null,
    currentEquity: null,
    startingEquity: null,
    dailyDrawdownPct: 0,
    riskLevel: "ok",
    tradeCount: 0,
    openCount: 0,
    winRate: null,
    tokensUsed: 0,
    tokensTotal: null,
    asOf: new Date().toISOString(),
  };
}