import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mulberry32,
  seedForDate,
  buildCandles,
  vwapOf,
  meterOf,
  fmtPrice,
  utcClock,
  defaultState,
  sanitize,
  loadState,
  saveState,
  appendStep,
  AGENTS,
  CANDLE_COUNT,
  TIMELINE_CAP,
  STORAGE_KEY,
} from "../src/hub/singleDashboard.js";

test("seeded walk is deterministic per seed and differs across seeds", () => {
  const a = buildCandles(20261108);
  const b = buildCandles(20261108);
  const c = buildCandles(20261109);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.length, CANDLE_COUNT);
});

test("seedForDate uses UTC calendar day", () => {
  assert.equal(seedForDate(new Date("2026-11-08T23:59:59Z")), 20261108);
  assert.equal(seedForDate(new Date("2026-11-09T00:00:01Z")), 20261109);
});

test("candles are sane OHLC with positive volume", () => {
  for (const k of buildCandles(42)) {
    assert.ok(k.h >= Math.max(k.o, k.c));
    assert.ok(k.l <= Math.min(k.o, k.c));
    assert.ok(k.l > 0 && k.v > 0);
  }
});

test("vwap lies inside close range and meter stays 0..100", () => {
  const candles = buildCandles(7);
  const closes = candles.map((k) => k.c);
  const v = vwapOf(candles);
  assert.ok(v >= Math.min(...closes) && v <= Math.max(...closes));
  const m = meterOf(candles);
  assert.ok(m >= 0 && m <= 100);
  assert.equal(vwapOf([]), 0);
  assert.equal(meterOf([]), 50);
});

test("mulberry32 stays in [0,1)", () => {
  const rng = mulberry32(1);
  for (let i = 0; i < 200; i += 1) {
    const x = rng();
    assert.ok(x >= 0 && x < 1);
  }
});

test("fmtPrice and utcClock formats", () => {
  assert.equal(fmtPrice(3993.7331), "3993.733");
  assert.match(utcClock(new Date("2026-11-08T14:22:09Z")), /^14:22:09$/);
});

test("sanitize falls back on hostile input and caps timeline", () => {
  assert.deepEqual(sanitize(null), defaultState());
  const hostile = { missionActive: "yes", startedAt: 5, timeline: [{ ts: "t", label: "x".repeat(300) }, { bad: 1 }] };
  const s = sanitize(hostile);
  assert.equal(s.missionActive, false);
  assert.equal(s.startedAt, null);
  assert.equal(s.timeline.length, 1);
  assert.equal(s.timeline[0].label.length, 120);
});

test("storage round-trip and broken JSON fallback", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  const state = appendStep(defaultState(), "MISSION STARTED", new Date("2026-11-08T14:22:09Z"));
  saveState(storage, { ...state, missionActive: true, startedAt: "2026-11-08T14:22:09.000Z" });
  const loaded = loadState(storage);
  assert.equal(loaded.missionActive, true);
  assert.equal(loaded.timeline.length, 1);
  assert.ok(store.get(STORAGE_KEY).includes("MISSION STARTED"));
  store.set(STORAGE_KEY, "{broken");
  assert.deepEqual(loadState(storage), defaultState());
});

test("appendStep caps timeline at TIMELINE_CAP and keeps newest", () => {
  let s = defaultState();
  for (let i = 0; i < TIMELINE_CAP + 10; i += 1) s = appendStep(s, `STEP ${i}`);
  assert.equal(s.timeline.length, TIMELINE_CAP);
  assert.equal(s.timeline[s.timeline.length - 1].label, `STEP ${TIMELINE_CAP + 9}`);
});

test("agents list has exactly 6 bots", () => {
  assert.equal(AGENTS.length, 6);
  assert.ok(AGENTS.every((a) => a.name && a.kaam));
});