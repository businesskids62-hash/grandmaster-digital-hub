import { randomUUID } from "node:crypto";
import { dailyDrawdownPct, isHardBlocked, riskLevelFor } from "./risk.js";
import { containsCredentialKey } from "./policy.js";

const DEFAULT_STARTING_EQUITY = Number(process.env.PAPER_STARTING_EQUITY || 10000);
const DEFAULT_DAILY_TOKENS = Number(process.env.PAPER_DAILY_TOKENS || 10);

function utcDate(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

function nextUtcMidnightIso(d = new Date()) {
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1));
  return next.toISOString();
}

function validateTradeInput(input) {
  if (containsCredentialKey(input)) throw new Error("CREDENTIAL_INPUT_BLOCKED");
  const symbol = String(input?.symbol || "").trim().toUpperCase();
  const side = String(input?.side || "").trim().toUpperCase();
  const volume = Number(input?.volume);
  const entryPrice = Number(input?.entryPrice ?? input?.entry_price);
  if (!symbol) throw new Error("INVALID_SYMBOL");
  if (side !== "BUY" && side !== "SELL") throw new Error("INVALID_SIDE");
  if (!Number.isFinite(volume) || volume <= 0) throw new Error("INVALID_VOLUME");
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) throw new Error("INVALID_ENTRY_PRICE");
  return { symbol, side, volume, entryPrice };
}

export async function ensurePaperAccount(db, userId, now = new Date()) {
  const nowIso = now.toISOString();
  return db.transaction((tx) => {
    let row = tx.get("SELECT * FROM paper_accounts WHERE user_id = ?", [userId]);
    if (row) return row;
    const start = DEFAULT_STARTING_EQUITY;
    tx.run(
      `INSERT INTO paper_accounts (user_id, starting_equity, current_equity, peak_equity, currency, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'USD', ?, ?)`,
      [userId, start, start, start, nowIso, nowIso],
    );
    return tx.get("SELECT * FROM paper_accounts WHERE user_id = ?", [userId]);
  });
}

export async function ensurePaperSettings(db, userId, now = new Date()) {
  const nowIso = now.toISOString();
  return db.transaction((tx) => {
    let row = tx.get("SELECT * FROM paper_settings WHERE user_id = ?", [userId]);
    if (row) return row;
    tx.run(
      `INSERT INTO paper_settings (user_id, mode, auto_paper_enabled, updated_at) VALUES (?, 'manual', 0, ?)`,
      [userId, nowIso],
    );
    return tx.get("SELECT * FROM paper_settings WHERE user_id = ?", [userId]);
  });
}

export async function ensureDailyEquity(db, userId, account, now = new Date()) {
  const date = utcDate(now);
  const nowIso = now.toISOString();
  return db.transaction((tx) => {
    let row = tx.get("SELECT * FROM daily_equity WHERE user_id = ? AND trade_date = ?", [userId, date]);
    if (row) return row;
    const start = Number(account?.current_equity ?? account?.starting_equity ?? DEFAULT_STARTING_EQUITY);
    tx.run(
      `INSERT INTO daily_equity (user_id, trade_date, starting_equity, peak_equity, currency, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, date, start, start, account?.currency || "USD", nowIso],
    );
    return tx.get("SELECT * FROM daily_equity WHERE user_id = ? AND trade_date = ?", [userId, date]);
  });
}

export async function ensureDailyTokens(db, userId, now = new Date()) {
  const date = utcDate(now);
  const nowIso = now.toISOString();
  return db.transaction((tx) => {
    let row = tx.get("SELECT * FROM daily_tokens WHERE user_id = ? AND trade_date = ?", [userId, date]);
    if (row) return row;
    tx.run(
      `INSERT INTO daily_tokens (user_id, trade_date, tokens_total, tokens_used, reset_at) VALUES (?, ?, ?, 0, ?)`,
      [userId, date, DEFAULT_DAILY_TOKENS, nextUtcMidnightIso(now)],
    );
    return tx.get("SELECT * FROM daily_tokens WHERE user_id = ? AND trade_date = ?", [userId, date]);
  });
}
export async function openPaperTrade(db, input) {
  const userId = String(input?.userId || "").trim();
  if (!userId) throw new Error("USER_ID_REQUIRED");
  const { symbol, side, volume, entryPrice } = validateTradeInput(input);
  const now = input?.now instanceof Date ? input.now : new Date();
  const nowIso = now.toISOString();
  const date = utcDate(now);
  const requestedMode = String(input?.requestedMode || "manual").toLowerCase();

  return db.transaction((tx) => {
    let account = tx.get("SELECT * FROM paper_accounts WHERE user_id = ?", [userId]);
    if (!account) {
      const start = DEFAULT_STARTING_EQUITY;
      tx.run(
        `INSERT INTO paper_accounts (user_id, starting_equity, current_equity, peak_equity, currency, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'USD', ?, ?)`,
        [userId, start, start, start, nowIso, nowIso],
      );
      account = { user_id: userId, starting_equity: start, current_equity: start, peak_equity: start, currency: "USD" };
    }
    let settings = tx.get("SELECT * FROM paper_settings WHERE user_id = ?", [userId]);
    if (!settings) {
      tx.run(
        `INSERT INTO paper_settings (user_id, mode, auto_paper_enabled, updated_at) VALUES (?, 'manual', 0, ?)`,
        [userId, nowIso],
      );
      settings = { mode: "manual", auto_paper_enabled: 0 };
    }
    if (requestedMode === "auto" && Number(settings.auto_paper_enabled) !== 1) {
      throw new Error("AUTO_PAPER_NOT_ENABLED");
    }

    let daily = tx.get("SELECT * FROM daily_equity WHERE user_id = ? AND trade_date = ?", [userId, date]);
    if (!daily) {
      const start = Number(account.current_equity);
      tx.run(
        `INSERT INTO daily_equity (user_id, trade_date, starting_equity, peak_equity, currency, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, date, start, start, account.currency || "USD", nowIso],
      );
      daily = { starting_equity: start, peak_equity: start };
    }

    let tokens = tx.get("SELECT * FROM daily_tokens WHERE user_id = ? AND trade_date = ?", [userId, date]);
    if (!tokens) {
      tx.run(
        `INSERT INTO daily_tokens (user_id, trade_date, tokens_total, tokens_used, reset_at) VALUES (?, ?, ?, 0, ?)`,
        [userId, date, DEFAULT_DAILY_TOKENS, nextUtcMidnightIso(now)],
      );
      tokens = { tokens_total: DEFAULT_DAILY_TOKENS, tokens_used: 0 };
    }
    if (Number(tokens.tokens_used) >= Number(tokens.tokens_total)) {
      throw new Error("TOKEN_EXHAUSTED");
    }

    const dd = dailyDrawdownPct(daily.starting_equity, account.current_equity);
    if (isHardBlocked(dd)) throw new Error("DRAWDOWN_HARD_BLOCK");

    const tradeId = randomUUID();
    tx.run(
      `INSERT INTO paper_trades (id, user_id, symbol, side, volume, entry_price, opened_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'open')`,
      [tradeId, userId, symbol, side, volume, entryPrice, nowIso],
    );

    tx.run(
      `UPDATE daily_tokens SET tokens_used = tokens_used + 1 WHERE user_id = ? AND trade_date = ?`,
      [userId, date],
    );

    tx.run(
      `INSERT INTO equity_snapshots (id, user_id, snapshot_at, equity, balance, source) VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), userId, nowIso, account.current_equity, account.current_equity, "trade_open"],
    );

    return {
      tradeId,
      riskLevel: riskLevelFor(dd),
      drawdownPct: dd,
      tokensRemaining: Number(tokens.tokens_total) - Number(tokens.tokens_used) - 1,
    };
  });
}
export async function closePaperTrade(db, input) {
  const userId = String(input?.userId || "").trim();
  const tradeId = String(input?.tradeId || input?.trade_id || "").trim();
  const exitPrice = Number(input?.exitPrice ?? input?.exit_price);
  if (!userId) throw new Error("USER_ID_REQUIRED");
  if (!tradeId) throw new Error("TRADE_ID_REQUIRED");
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) throw new Error("INVALID_EXIT_PRICE");

  const now = input?.now instanceof Date ? input.now : new Date();
  const nowIso = now.toISOString();
  const date = utcDate(now);

  return db.transaction((tx) => {
    const trade = tx.get("SELECT * FROM paper_trades WHERE id = ? AND user_id = ?", [tradeId, userId]);
    if (!trade) throw new Error("TRADE_NOT_FOUND");
    if (trade.status !== "open") throw new Error("TRADE_NOT_OPEN");

    let pnl;
    if (trade.side === "BUY") pnl = (exitPrice - trade.entry_price) * trade.volume;
    else pnl = (trade.entry_price - exitPrice) * trade.volume;

    tx.run(
      `UPDATE paper_trades SET exit_price = ?, closed_at = ?, status = 'closed', pnl = ? WHERE id = ?`,
      [exitPrice, nowIso, pnl, tradeId],
    );

    const account = tx.get("SELECT * FROM paper_accounts WHERE user_id = ?", [userId]);
    if (!account) throw new Error("ACCOUNT_NOT_FOUND");
    const newEquity = Number(account.current_equity) + Number(pnl);
    const newPeak = Math.max(Number(account.peak_equity), newEquity);
    tx.run(
      `UPDATE paper_accounts SET current_equity = ?, peak_equity = ?, updated_at = ? WHERE user_id = ?`,
      [newEquity, newPeak, nowIso, userId],
    );

    let daily = tx.get("SELECT * FROM daily_equity WHERE user_id = ? AND trade_date = ?", [userId, date]);
    if (!daily) {
      tx.run(
        `INSERT INTO daily_equity (user_id, trade_date, starting_equity, peak_equity, currency, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [userId, date, account.current_equity, Math.max(account.peak_equity, account.current_equity), account.currency || "USD", nowIso],
      );
      daily = { starting_equity: account.current_equity };
    }
    tx.run(
      `UPDATE daily_equity SET peak_equity = MAX(peak_equity, ?) WHERE user_id = ? AND trade_date = ?`,
      [newEquity, userId, date],
    );

    tx.run(
      `INSERT INTO equity_snapshots (id, user_id, snapshot_at, equity, balance, source) VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), userId, nowIso, newEquity, newEquity, "trade_close"],
    );

    const dd = dailyDrawdownPct(daily.starting_equity, newEquity);
    return {
      tradeId,
      pnl,
      equity: newEquity,
      drawdownPct: dd,
      riskLevel: riskLevelFor(dd),
    };
  });
}

export async function setAutoPaperEnabled(db, userId, enabled, now = new Date()) {
  const nowIso = now.toISOString();
  await ensurePaperSettings(db, userId, now);
  await db.run(
    `UPDATE paper_settings SET auto_paper_enabled = ?, updated_at = ? WHERE user_id = ?`,
    [enabled ? 1 : 0, nowIso, userId],
  );
  return db.get("SELECT * FROM paper_settings WHERE user_id = ?", [userId]);
}

export { utcDate, nextUtcMidnightIso, DEFAULT_STARTING_EQUITY, DEFAULT_DAILY_TOKENS };

