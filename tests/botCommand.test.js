import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOOT_MS,
  MAX_STRIKES,
  SIGNAL_DEFS,
  START_BALANCE,
  applyBotCommand,
  advanceBoot,
  defaultState,
  demoReply,
  exportPayload,
  guardInspect,
  loadState,
  mulberry32,
  parseChatCommand,
  recomputeAccount,
  runBotTick,
  sanitize,
  saveState,
  tickSignals,
} from "../src/hub/botEngine.js";

const clone = (v) => structuredClone(v);

test("default state is a sane demo baseline", () => {
  const s = defaultState();
  assert.equal(s.bot.state, "STOPPED");
  assert.equal(s.account.balance, START_BALANCE);
  assert.equal(Object.keys(s.signals).length, SIGNAL_DEFS.length);
  assert.equal(s.guard.strikes, 0);
});

test("sanitize rejects hostile localStorage payloads", () => {
  const s = sanitize({
    bot: { state: "HACKED", load: 9999, boots: -5 },
    sim: { volatility: 500, speedMs: 1, trend: 7, seed: -1 },
    account: { balance: "NaN", open: [{ symbol: "evil", side: "X" }] },
    guard: { strikes: 99 },
    chat: "not-an-array",
  });
  assert.equal(s.bot.state, "STOPPED");
  assert.equal(s.bot.load, 100);
  assert.equal(s.sim.volatility, 100);
  assert.equal(s.sim.speedMs, 200);
  assert.equal(s.sim.trend, 0);
  assert.equal(s.account.open.length, 0);
  assert.equal(s.guard.strikes, MAX_STRIKES);
  assert.ok(Array.isArray(s.chat) && s.chat.length > 0);
  assert.equal(sanitize(null).bot.state, "STOPPED");
});

test("bot command state machine enforces legal transitions", () => {
  let s = defaultState();
  assert.equal(applyBotCommand(s, "PAUSE").ok, false);
  s = applyBotCommand(s, "START").state;
  assert.equal(s.bot.state, "RUNNING");
  assert.equal(applyBotCommand(clone(s), "START").ok, false);
  s = applyBotCommand(s, "PAUSE").state;
  assert.equal(s.bot.state, "PAUSED");
  s = applyBotCommand(s, "STOP").state;
  assert.equal(s.bot.state, "STOPPED");
  assert.equal(applyBotCommand(clone(s), "STOP").ok, false);
});

test("reboot boots then runs; reset keeps prefs, chat and guard", () => {
  let s = defaultState();
  s.sim.volatility = 77;
  s.guard.strikes = 3;
  s = applyBotCommand(s, "REBOOT", 1000).state;
  assert.equal(s.bot.state, "BOOTING");
  assert.equal(s.bot.boots, 1);
  s = advanceBoot(s, 1000 + BOOT_MS + 10);
  assert.equal(s.bot.state, "RUNNING");
  const reset = applyBotCommand(s, "RESET").state;
  assert.equal(reset.bot.state, "STOPPED");
  assert.equal(reset.sim.volatility, 77);
  assert.equal(reset.guard.strikes, 3);
  assert.equal(reset.account.balance, START_BALANCE);
});

test("guard refuses angry trade talk ten times then locks", () => {
  let s = defaultState();
  const now = 1_000_000;
  for (let i = 1; i <= MAX_STRIKES; i += 1) {
    const res = guardInspect(s, "gussa aa raha hai, abhi buy order kholo", now + i);
    assert.equal(res.blocked, true);
    assert.equal(s.guard.strikes, i);
    assert.match(res.reply, /DEMO AI/);
  }
  assert.ok(s.guard.lockedUntil > now);
  const locked = guardInspect(s, "sell everything now", now + 2000);
  assert.equal(locked.blocked, true);
  assert.match(locked.reply, /LOCKED/);
  const calm = guardInspect(s, "scratch kya hai?", now + 2000);
  assert.equal(calm.blocked, false);
  const expired = guardInspect(s, "buy btc", s.guard.lockedUntil + 1);
  assert.equal(expired.blocked, false);
  assert.equal(s.guard.strikes, 0);
});

test("calm trade questions are not strikes", () => {
  const s = defaultState();
  const res = guardInspect(s, "btc ka simulated price kya hai?", 500);
  assert.equal(res.blocked, false);
  assert.equal(s.guard.strikes, 0);
});

test("guard blocks START and REBOOT while locked", () => {
  const s = defaultState();
  s.guard.lockedUntil = Date.now() + 60000;
  assert.equal(applyBotCommand(s, "START").ok, false);
  assert.equal(applyBotCommand(s, "REBOOT").ok, false);
  assert.equal(applyBotCommand(s, "STOP").ok, false); // already stopped
});

test("account math: drawdown tracks peak equity", () => {
  const s = defaultState();
  s.account.balance = 9000;
  s.account.peakEquity = 10000;
  recomputeAccount(s);
  assert.equal(s.account.equity, 9000);
  assert.ok(Math.abs(s.account.drawdownPct - 10) < 1e-9);
  assert.equal(s.account.freeMargin, 9000);
});

test("signal ticks stay bounded and history capped", () => {
  const s = defaultState();
  const rng = mulberry32(42);
  s.sim.volatility = 100;
  for (let i = 0; i < 300; i += 1) tickSignals(s, rng);
  for (const def of SIGNAL_DEFS) {
    const sig = s.signals[def.id];
    assert.ok(sig.price >= def.base * 0.2 && sig.price <= def.base * 5);
    assert.ok(sig.history.length <= 40);
    assert.ok(sig.strength >= 0 && sig.strength <= 100);
  }
});

test("bot only opens demo trades while RUNNING", () => {
  const stopped = defaultState();
  const rng = mulberry32(7);
  for (let i = 0; i < 60; i += 1) runBotTick(stopped, rng, i);
  assert.equal(stopped.account.open.length, 0);
  const running = applyBotCommand(defaultState(), "START").state;
  const rng2 = mulberry32(7);
  for (let i = 0; i < 60; i += 1) runBotTick(running, rng2, i);
  assert.ok(running.account.closed.length + running.account.open.length > 0);
  assert.ok(running.account.open.length <= 3);
});

test("chat commands parse and demo replies stay in demo voice", () => {
  assert.equal(parseChatCommand("/start"), "START");
  assert.equal(parseChatCommand("/STATUS now"), "STATUS");
  assert.equal(parseChatCommand("hello"), null);
  const s = defaultState();
  assert.match(demoReply(s, "/help"), /DEMO AI/);
  assert.match(demoReply(s, "btc"), /simulated price/);
});

test("persistence round-trips through a storage-like object", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  const s = applyBotCommand(defaultState(), "START").state;
  s.chat.push({ id: "x", role: "user", kind: "guard", text: "test", at: 1 });
  assert.equal(saveState(storage, s), true);
  const back = loadState(storage);
  assert.equal(back.bot.state, "RUNNING");
  assert.equal(back.chat.at(-1).kind, "guard");
  store.set("gm5:botCommand", "{broken json");
  assert.equal(loadState(storage).bot.state, "STOPPED");
});

test("export payload is labelled DEMO_ONLY", () => {
  const payload = exportPayload(defaultState());
  assert.equal(payload.mode, "DEMO_ONLY");
  assert.match(payload.notice, /Virtual simulation/);
});