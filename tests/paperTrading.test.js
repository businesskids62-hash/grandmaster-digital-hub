import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createQueryApi } from "../lib/db/sqliteAdapter.js";
import { migrate } from "../lib/db/migrations.js";
import { ensurePaperAccount, openPaperTrade, closePaperTrade } from "../lib/paperTrading/service.js";
import { getPaperMetrics } from "../lib/paperTrading/metrics.js";
import { assertNoBrokerCredentials, containsCredentialKey } from "../lib/paperTrading/policy.js";
import { dailyDrawdownPct, isHardBlocked } from "../lib/paperTrading/risk.js";

const openDb = async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const api = createQueryApi(db, { initialize: async (sync) => migrate(sync) });
  const now = new Date().toISOString();
  await api.run(
    "INSERT INTO users (id, email, password_hash, role, created_at, updated_at) VALUES (?,?,?,?,?,?)",
    ["u1", "u1@example.com", "hash", "student", now, now],
  );
  return api;
};

test("paper trade open consumes token and updates metrics", async () => {
  const db = await openDb();
  const opened = await openPaperTrade(db, { userId: "u1", symbol: "EURUSD", side: "BUY", volume: 1, entryPrice: 1.1 });
  assert.ok(opened.tradeId);
  assert.equal(opened.tokensRemaining, 9);
  const metrics = await getPaperMetrics(db, "u1");
  assert.equal(metrics.tradeCount, 1);
  assert.equal(metrics.openCount, 1);
  await db.close();
});

test("token exhaustion blocks further opens", async () => {
  const db = await openDb();
  for (let i = 0; i < 10; i += 1) {
    await openPaperTrade(db, { userId: "u1", symbol: "EURUSD", side: "BUY", volume: 1, entryPrice: 1.1 });
  }
  await assert.rejects(
    openPaperTrade(db, { userId: "u1", symbol: "EURUSD", side: "BUY", volume: 1, entryPrice: 1.1 }),
    /TOKEN_EXHAUSTED/,
  );
  await db.close();
});

test("drawdown hard block prevents open", async () => {
  const db = await openDb();
  // force daily starting equity high and current low
  await ensurePaperAccount(db, "u1");
  const now = new Date().toISOString();
  const date = now.slice(0, 10);
  await db.run("UPDATE paper_accounts SET current_equity = 8000 WHERE user_id = ?", ["u1"]);
  await db.run(
    "INSERT OR REPLACE INTO daily_equity (user_id, trade_date, starting_equity, peak_equity, currency, created_at) VALUES (?,?,?,?,?,?)",
    ["u1", date, 10000, 10000, "USD", now],
  );
  assert.equal(isHardBlocked(dailyDrawdownPct(10000, 8000)), true);
  await assert.rejects(
    openPaperTrade(db, { userId: "u1", symbol: "EURUSD", side: "BUY", volume: 1, entryPrice: 1.1 }),
    /DRAWDOWN_HARD_BLOCK/,
  );
  await db.close();
});

test("close trade updates equity and pnl", async () => {
  const db = await openDb();
  const opened = await openPaperTrade(db, { userId: "u1", symbol: "EURUSD", side: "BUY", volume: 2, entryPrice: 1.1 });
  const closed = await closePaperTrade(db, { userId: "u1", tradeId: opened.tradeId, exitPrice: 1.2 });
  assert.equal(closed.pnl, (1.2 - 1.1) * 2);
  assert.ok(closed.equity > 10000);
  const metrics = await getPaperMetrics(db, "u1");
  assert.equal(metrics.realizedPnl, closed.pnl);
  assert.equal(metrics.openCount, 0);
  await db.close();
});

test("broker credential inputs are blocked", async () => {
  const db = await openDb();
  assert.equal(containsCredentialKey({ password: "x" }), true);
  assert.throws(() => assertNoBrokerCredentials({ MT5_PASSWORD: "secret" }), /REAL_BROKER_CREDENTIALS_PROHIBITED/);
  await db.close();
});