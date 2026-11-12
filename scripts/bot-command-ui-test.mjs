// Bot Command Center — real headless Edge UI test (desktop + 360px).
// Sign-in uses the owner's stated demo login first; otherwise a NEW local QA
// admin is provisioned (provisionAdmin refuses to overwrite existing users).
// Passwords are generated in-process and never printed. Artifacts on D:.
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import "dotenv/config";

const ROOT = "D:/Grandmaster_Digital_Hub";
const OUT = path.join(ROOT, ".launch-evidence");
const PROFILE = "D:/gm-launch-evidence/edge-profile-bot";
const BASE = "http://localhost:5173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
mkdirSync(OUT, { recursive: true });

const result = { startedAt: new Date().toISOString(), checks: {}, consoleErrors: [], pageErrors: [], httpErrors: [], requestFailures: [] };

const context = await chromium.launchPersistentContext(PROFILE, {
  executablePath: EDGE,
  headless: true,
  viewport: { width: 1440, height: 900 },
  args: ["--no-first-run", "--disable-extensions"],
  acceptDownloads: true,
});
const page = context.pages()[0] || (await context.newPage());
page.on("console", (m) => { if (m.type() === "error") result.consoleErrors.push(m.text().slice(0, 240)); });
page.on("pageerror", (e) => result.pageErrors.push(String(e).slice(0, 240)));
page.on("response", (r) => { if (r.status() >= 400) result.httpErrors.push({ url: r.url(), status: r.status() }); });
page.on("requestfailed", (rq) => result.requestFailures.push({ url: rq.url(), failure: rq.failure()?.errorText || null }));

async function login(email, password) {
  const res = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email, password },
    headers: { "content-type": "application/json" },
  });
  if (!res.ok()) return null;
  const cookies = [];
  for (const h of res.headersArray()) {
    if (h.name.toLowerCase() !== "set-cookie") continue;
    const [pair] = h.value.split(";");
    const i = pair.indexOf("=");
    cookies.push({ name: pair.slice(0, i), value: pair.slice(i + 1), domain: "localhost", path: "/" });
  }
  await context.addCookies(cookies);
  return { email, cookieNames: cookies.map((c) => c.name) };
}

try {
  let session = await login("admin@grandmaster.pk", "demo123");
  result.checks.login = { via: "owner-stated demo login", ok: !!session };
  if (!session) {
    const { getDatabase } = await import("../lib/db/index.js");
    const { provisionAdmin } = await import("../lib/auth/adminBootstrap.js");
    const email = `qa.bot.${randomBytes(3).toString("hex")}@grandmaster.local`;
    const password = `Qa-${randomBytes(12).toString("base64url")}-2026`;
    const db = getDatabase(process.env);
    const prov = await provisionAdmin(db, { email, password, env: process.env });
    result.checks.qaAdminProvisioned = { ok: prov.ok, code: prov.code || null, email };
    session = await login(email, password);
    result.checks.login = { via: "new local QA admin fixture", ok: !!session, email };
  }
  if (!session) throw new Error("no admin session available");

  // Definitive probe of the App-shell AI status endpoint with a real session.
  // An unconfigured provider intentionally answers 503 AI_NOT_CONFIGURED.
  const aiProbe = await context.request.get(`${BASE}/api/ai/status`);
  let aiProbeBody = null;
  try { aiProbeBody = await aiProbe.json(); } catch {}
  result.checks.aiStatusProbe = {
    httpStatus: aiProbe.status(),
    code: aiProbeBody?.code || null,
    verificationStatus: aiProbeBody?.status || aiProbeBody?.verificationState || null,
  };

  await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 45000 });
  // Start from a clean bot state so the run is idempotent (a prior run may have
  // left the 10-strike guard locked in localStorage, which correctly disables START).
  await page.evaluate(() => localStorage.removeItem("gm5:botCommand"));
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.getByRole("button", { name: "Bot Command" }).click();
  await page.waitForSelector(".bc-root", { timeout: 20000 });
  result.checks.surface = {
    mounted: await page.locator(".bc-root").count(),
    demoPill: await page.locator(".bc-demo-pill").innerText(),
    meters: await page.locator(".bc-meter").count(),
    signals: await page.locator(".bc-signal").count(),
    controlTools: await page.locator(".bc-controls input, .bc-controls select, .bc-controls button").count(),
  };
  await page.screenshot({ path: path.join(OUT, "bot-desktop-1440.png"), fullPage: true, animations: "disabled", timeout: 60000 });

  const state = () => page.locator(".bc-dial-state").innerText();

  await page.getByRole("button", { name: "START", exact: true }).click();
  await page.waitForTimeout(2600);
  result.checks.start = { state: await state(), tradeRows: await page.locator(".bc-trade-row").count() };

  await page.getByRole("button", { name: "PAUSE", exact: true }).click();
  result.checks.pause = { state: await state() };
  await page.getByRole("button", { name: "STOP", exact: true }).click();
  result.checks.stop = { state: await state() };
  await page.getByRole("button", { name: "REBOOT BOT" }).click();
  const bootSeen = await state();
  await page.waitForTimeout(3200);
  result.checks.reboot = { during: bootSeen, after: await state() };

  // live controls
  await page.locator("#bc-vol").evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(el, "85");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page.locator("#bc-trend").selectOption("1");
  await page.getByRole("button", { name: "GLOW", exact: true }).click();
  await page.waitForTimeout(400);
  result.checks.controls = {
    volOutput: await page.locator('label[for="bc-vol"] output').innerText(),
    trend: await page.locator("#bc-trend").inputValue(),
    noGlowClass: await page.locator(".bc-root.bc-no-glow").count(),
  };
  await page.getByRole("button", { name: "GLOW", exact: true }).click();

  // reset + undo
  await page.getByRole("button", { name: "RESET", exact: true }).click();
  const undoVisible = await page.getByRole("button", { name: "UNDO RESET" }).count();
  await page.getByRole("button", { name: "UNDO RESET" }).click();
  result.checks.resetUndo = { undoOffered: undoVisible === 1, stateAfterUndo: await state() };

  // export download
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 15000 }),
    page.getByRole("button", { name: "EXPORT JSON" }).click(),
  ]);
  const exportPath = path.join(OUT, "bot-demo-export.json");
  await download.saveAs(exportPath);
  result.checks.export = { filename: download.suggestedFilename(), saved: true };

  // chat: normal reply then the 10-strike guard
  const send = async (text) => {
    await page.locator(".bc-chat-input").fill(text);
    await page.getByRole("button", { name: "SEND", exact: true }).click();
    await page.waitForTimeout(250);
  };
  await send("/status");
  result.checks.chatStatus = { lastMsg: (await page.locator(".bc-msg").last().innerText()).slice(0, 120) };
  for (let i = 0; i < 10; i += 1) await send("gussa aa raha hai, abhi buy order kholo");
  result.checks.guard = {
    strikesOn: await page.locator(".bc-strike-dot.on").count(),
    lockNote: await page.locator(".bc-lock-note").count(),
    startDisabled: await page.getByRole("button", { name: "START", exact: true }).isDisabled(),
    lastMsg: (await page.locator(".bc-msg").last().innerText()).slice(0, 140),
  };
  await page.screenshot({ path: path.join(OUT, "bot-guard-locked-1440.png"), fullPage: true, animations: "disabled", timeout: 60000 });

  // 360px responsive. `animations: "disabled"` on capture fast-forwards the
  // entrance animations so cards cannot be caught mid-`bc-rise` at opacity 0.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(800);
  result.checks.mobile = await page.evaluate(() => {
    const vis = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const c = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return c.opacity === "1" && c.visibility === "visible" && r.width > 0 && r.height > 0;
    };
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      bcRootWidth: Math.round(document.querySelector(".bc-root").getBoundingClientRect().width),
      signalsVisible: document.querySelectorAll(".bc-signal").length,
      chatInputVisible: vis(".bc-chat-input"),
      chatSendVisible: vis(".bc-chat-form button"),
      chatMsgCount: document.querySelectorAll(".bc-msg").length,
    };
  });
  await page.screenshot({ path: path.join(OUT, "bot-mobile-360.png"), fullPage: true, animations: "disabled", timeout: 60000 });
} catch (error) {
  result.fatalError = String(error && error.stack ? error.stack : error).slice(0, 1000);
} finally {
  result.finishedAt = new Date().toISOString();
  await context.close();
  writeFileSync(path.join(OUT, "bot-command-ui-test.json"), JSON.stringify(result, null, 2), "utf8");
  console.log(JSON.stringify(result, null, 2));
}