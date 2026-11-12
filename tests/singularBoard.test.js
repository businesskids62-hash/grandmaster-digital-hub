import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clampValue,
  signalFor,
  riskFor,
  classifyMeter,
  sanitize,
  defaultState,
  loadState,
  saveState,
  randomValue,
  STORAGE_KEY,
} from "../src/hub/singularBoard.js";

test("meter bands: <=30 SELL, >=70 BUY, else WAIT", () => {
  assert.equal(signalFor(0), "SELL");
  assert.equal(signalFor(30), "SELL");
  assert.equal(signalFor(31), "WAIT");
  assert.equal(signalFor(68), "WAIT");
  assert.equal(signalFor(70), "BUY");
  assert.equal(signalFor(100), "BUY");
});

test("clamp keeps value within 0..100 and handles junk", () => {
  assert.equal(clampValue(-5), 0);
  assert.equal(clampValue(150), 100);
  assert.equal(clampValue(68.4), 68);
  assert.equal(clampValue("abc"), 50);
});

test("risk traffic light maps extremes/high, calm WAIT/low, action/medium", () => {
  assert.equal(riskFor(5).level, "HIGH");
  assert.equal(riskFor(95).level, "HIGH");
  assert.equal(riskFor(50).level, "LOW");
  assert.equal(riskFor(40).level, "LOW");
  assert.equal(riskFor(20).level, "MEDIUM");
  assert.equal(riskFor(75).level, "MEDIUM");
});

test("classifyMeter produces signal, color, verdict, risk and a bot line", () => {
  const m = classifyMeter(68);
  assert.equal(m.signal, "WAIT");
  assert.equal(m.value, 68);
  assert.match(m.verdict, /WAIT/);
  assert.equal(m.riskLevel, "LOW");
  assert.ok(m.botLine.length > 0);
  assert.ok(["#ff4d5e", "#f5b83d", "#3df08c"].includes(m.color));
});

test("sanitize falls back to default on hostile input", () => {
  assert.deepEqual(sanitize(null), defaultState());
  assert.deepEqual(sanitize({ value: 999 }), { value: 100 });
  assert.deepEqual(sanitize({ value: "x" }), { value: 50 });
});

test("storage round-trips and broken JSON falls back", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  saveState(storage, { value: 73 });
  assert.equal(store.get(STORAGE_KEY), JSON.stringify({ value: 73 }));
  assert.deepEqual(loadState(storage), { value: 73 });
  store.set(STORAGE_KEY, "{broken");
  assert.deepEqual(loadState(storage), defaultState());
});

test("randomValue stays in 0..100", () => {
  assert.equal(randomValue(() => 0), 0);
  assert.equal(randomValue(() => 0.999), 100);
  for (let i = 0; i < 50; i += 1) {
    const v = randomValue();
    assert.ok(v >= 0 && v <= 100);
  }
});