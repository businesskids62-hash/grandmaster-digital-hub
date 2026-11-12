// Focused mobile inspection of the Bot Command chat card at 360px.
// Dumps geometry + computed styles + text so an "empty box" rendering defect
// can be confirmed or ruled out from the live DOM, not a stale screenshot.
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import "dotenv/config";

const ROOT = "D:/Grandmaster_Digital_Hub";
const OUT = path.join(ROOT, ".launch-evidence");
const PROFILE = "D:/gm-launch-evidence/edge-profile-inspect";
const BASE = "http://localhost:5173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
mkdirSync(OUT, { recursive: true });

const context = await chromium.launchPersistentContext(PROFILE, {
  executablePath: EDGE,
  headless: true,
  viewport: { width: 1440, height: 900 },
  args: ["--no-first-run", "--disable-extensions"],
});
const page = context.pages()[0] || (await context.newPage());
const out = { consoleErrors: [], pageErrors: [] };
page.on("console", (m) => { if (m.type() === "error") out.consoleErrors.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => out.pageErrors.push(String(e).slice(0, 200)));

async function login(email, password) {
  const res = await context.request.post(`${BASE}/api/auth/login`, {
    data: { email, password }, headers: { "content-type": "application/json" },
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
  return true;
}

try {
  let ok = await login("admin@grandmaster.pk", "demo123");
  if (!ok) {
    const { getDatabase } = await import("../lib/db/index.js");
    const { provisionAdmin } = await import("../lib/auth/adminBootstrap.js");
    const email = `qa.inspect.${randomBytes(3).toString("hex")}@grandmaster.local`;
    const password = `Qa-${randomBytes(12).toString("base64url")}-2026`;
    const db = getDatabase(process.env);
    await provisionAdmin(db, { email, password, env: process.env });
    ok = await login(email, password);
    out.fixture = email;
  }
  if (!ok) throw new Error("no session");

  await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 45000 });
  await page.evaluate(() => localStorage.removeItem("gm5:botCommand"));
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await page.getByRole("button", { name: "Bot Command" }).click();
  await page.waitForSelector(".bc-root", { timeout: 20000 });

  // seed a normal reply + one guard strike so the log has content
  await page.locator(".bc-chat-input").fill("/status");
  await page.getByRole("button", { name: "SEND", exact: true }).click();
  await page.waitForTimeout(300);
  await page.locator(".bc-chat-input").fill("gussa aa raha hai, abhi buy order kholo");
  await page.getByRole("button", { name: "SEND", exact: true }).click();
  await page.waitForTimeout(500);

  await page.setViewportSize({ width: 360, height: 740 });
  await page.waitForTimeout(800);

  out.layout = await page.evaluate(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { y: Math.round(r.y), h: Math.round(r.height), w: Math.round(r.width) }; };
    const vis = (el) => { const c = getComputedStyle(el); return { opacity: c.opacity, display: c.display, visibility: c.visibility, animation: c.animationName }; };
    const grid = document.querySelector(".bc-grid");
    const cards = grid ? [...grid.children].map((el) => ({ cls: el.className, rect: rect(el), vis: vis(el) })) : [];
    const sig = document.querySelector(".bc-signal");
    return {
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      gridRect: grid ? rect(grid) : null,
      cards,
      signalCount: document.querySelectorAll(".bc-signal").length,
      firstSignal: sig ? { rect: rect(sig), vis: vis(sig) } : null,
    };
  });

  out.chat = await page.evaluate(() => {
    const card = document.querySelector(".bc-chat-card");
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
    const style = (el) => { const c = getComputedStyle(el); return { display: c.display, opacity: c.opacity, visibility: c.visibility, color: c.color }; };
    const parts = {};
    for (const sel of [".bc-card-title", ".bc-strikes", ".bc-chat-log", ".bc-chat-form", ".bc-chat-input", ".bc-hint"]) {
      const el = card.querySelector(sel);
      parts[sel] = el ? { rect: rect(el), style: style(el), text: (el.innerText || el.value || "").slice(0, 60) } : null;
    }
    const msgs = [...card.querySelectorAll(".bc-msg")].map((m) => ({ cls: m.className, rect: rect(m), style: style(m), text: m.innerText.slice(0, 50) }));
    return { cardRect: rect(card), cardStyle: style(card), parts, msgCount: msgs.length, msgs: msgs.slice(-4) };
  });
  await page.screenshot({ path: path.join(OUT, "bot-mobile-chat-inspect.png"), fullPage: true });
} catch (e) {
  out.fatalError = String(e && e.stack ? e.stack : e).slice(0, 800);
} finally {
  await context.close();
  writeFileSync(path.join(OUT, "bot-mobile-chat-inspect.json"), JSON.stringify(out, null, 2), "utf8");
  console.log(JSON.stringify(out, null, 2));
}