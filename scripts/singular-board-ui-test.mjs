// Singular Board — real headless Edge UI verification (360px mobile + desktop).
// Public DEMO route, no login. Artifacts + profile live on D: (C: untouched).
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = "D:/Grandmaster_Digital_Hub";
const OUT = path.join(ROOT, ".launch-evidence");
const PROFILE = "D:/gm-launch-evidence/edge-profile-singular";
const BASE = "http://localhost:5173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const WARNING =
  "Ye real trading advice NAHI hai. Sirf seekhne ke liye DEMO hai. Real paisa lagane se pehle seekho.";
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const result = {
  startedAt: new Date().toISOString(),
  url: `${BASE}/singular-board`,
  checks: {},
  consoleErrors: [],
  pageErrors: [],
  httpErrors: [],
  requestFailures: [],
};
let failures = 0;
function check(name, ok, detail) {
  result.checks[name] = { ok: !!ok, detail };
  if (!ok) failures += 1;
}

const context = await chromium.launchPersistentContext(PROFILE, {
  executablePath: EDGE,
  headless: true,
  viewport: { width: 360, height: 740 },
  args: ["--no-first-run", "--disable-extensions"],
});
const page = context.pages()[0] || (await context.newPage());
page.on("console", (m) => { if (m.type() === "error") result.consoleErrors.push(m.text().slice(0, 240)); });
page.on("pageerror", (e) => result.pageErrors.push(String(e).slice(0, 240)));
page.on("response", (r) => { if (r.status() >= 400) result.httpErrors.push({ url: r.url(), status: r.status() }); });
page.on("requestfailed", (rq) => result.requestFailures.push({ url: rq.url(), failure: rq.failure()?.errorText || null }));

async function setValue(v) {
  await page.evaluate((value) => localStorage.setItem("gm5:singularBoard", JSON.stringify({ value })), v);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sb-dial-value");
}
async function readUi() {
  return page.evaluate(() => ({
    value: document.querySelector(".sb-dial-value")?.textContent?.trim(),
    signalBox: document.querySelector(".sb-box .sb-box-value")?.textContent?.trim(),
    verdict: document.querySelector(".sb-verdict")?.textContent?.trim(),
    riskText: document.querySelector(".sb-risk-text")?.textContent?.trim(),
    lit: ["on-red", "on-yellow", "on-green"].filter((c) => document.querySelector(`.sb-light.${c}`)),
    stroke: document.querySelector(".sb-dial-fill")?.getAttribute("stroke"),
    botLine: document.querySelector(".sb-bot-text")?.textContent?.trim(),
    riskBoxHeight: document.querySelectorAll(".sb-box .sb-box-value")[2]?.getBoundingClientRect().height,
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}
async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: true, animations: "disabled", timeout: 60000 });
}

try {
  const resp = await page.goto(`${BASE}/singular-board`, { waitUntil: "networkidle", timeout: 60000 });
  check("httpStatus", resp && resp.status() === 200, { status: resp ? resp.status() : null });
  await page.waitForSelector(".sb-dial-value", { timeout: 15000 });
  // Prove the fresh default, not a leftover persisted value.
  await page.evaluate(() => localStorage.removeItem("gm5:singularBoard"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sb-dial-value");

  const warning = (await page.textContent(".sb-warning")).replace(/\s+/g, " ").trim();
  check("warningBarExactText", warning.includes(WARNING), { text: warning });

  const initial = await readUi();
  check("defaultState50Wait", initial.value === "50" && initial.verdict.startsWith("WAIT") && initial.riskText.includes("LOW") && initial.lit.join() === "on-green", initial);
  const labels = await page.$$eval(".sb-box-label", (els) => els.map((e) => e.textContent.trim()));
  const botCaption = (await page.textContent(".sb-bot-caption")).trim();
  check("fourBoxes", labels.length === 3 && labels.join("|") === "Aaj Ka Signal|Meter Strength|Risk Level" && botCaption === "BOT KI BAAT · DEMO", { labels, botCaption });
  check("mobileNoOverflow360", initial.scrollWidth <= 360, { scrollWidth: initial.scrollWidth, innerWidth: initial.innerWidth });
  await shot("singular-360-wait.png");

  // [BOT SE POOCHO] must change the value (random can repeat; allow 5 tries).
  const before = Number(initial.value);
  let after = before;
  let attempts = 0;
  while (attempts < 5 && after === before) {
    await page.click(".sb-ask");
    await page.waitForTimeout(150);
    after = Number((await readUi()).value);
    attempts += 1;
  }
  const stored = await page.evaluate(() => localStorage.getItem("gm5:singularBoard"));
  check("askBotChangesValue", after !== before, { before, after, attempts });
  check("askBotPersistsToStorage", stored === JSON.stringify({ value: after }), { stored, after });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sb-dial-value");
  const reloaded = Number((await readUi()).value);
  check("valueSurvivesReload", reloaded === after, { reloaded, after });

  // All three bands rendered from real localStorage state.
  const bands = [
    { v: 15, signal: "SELL", risk: "Medium / MEDIUM", lit: "on-yellow", stroke: "#ff4d5e", png: null },
    { v: 5, signal: "SELL", risk: "Zyada / HIGH", lit: "on-red", stroke: "#ff4d5e", png: "singular-360-sell.png" },
    { v: 50, signal: "WAIT", risk: "Kam / LOW", lit: "on-green", stroke: "#f5b83d", png: null },
    { v: 85, signal: "BUY", risk: "Medium / MEDIUM", lit: "on-yellow", stroke: "#3df08c", png: "singular-360-buy.png" },
  ];
  for (const b of bands) {
    await setValue(b.v);
    const ui = await readUi();
    check(`band${b.v}${b.signal}`, ui.value === String(b.v) && ui.signalBox === b.signal && ui.riskText === b.risk && ui.lit.join() === b.lit && ui.stroke === b.stroke && ui.botLine.length > 0 && ui.scrollWidth <= 360, ui);
    if (b.v === 85) check("riskBoxSingleLine360", ui.riskBoxHeight > 0 && ui.riskBoxHeight < 30, { riskBoxHeight: ui.riskBoxHeight });
    if (b.png) await shot(b.png);
  }

  // Desktop 1440px.
  await setValue(50);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const desk = await readUi();
  check("desktopNoOverflow1440", desk.scrollWidth <= 1440, { scrollWidth: desk.scrollWidth, innerWidth: desk.innerWidth });
  await shot("singular-desktop.png");

  check("zeroConsoleErrors", result.consoleErrors.length === 0, result.consoleErrors);
  check("zeroPageErrors", result.pageErrors.length === 0, result.pageErrors);
  check("zeroHttpErrors", result.httpErrors.length === 0, result.httpErrors);
  check("zeroRequestFailures", result.requestFailures.length === 0, result.requestFailures);
} catch (err) {
  failures += 1;
  result.fatal = String(err && err.stack ? err.stack : err).slice(0, 1200);
} finally {
  await context.close();
  result.wallMs = Date.now() - t0;
  result.finishedAt = new Date().toISOString();
  result.verdict = failures === 0 && !result.fatal ? "PASS" : "FAIL";
  result.failedChecks = Object.entries(result.checks).filter(([, c]) => !c.ok).map(([n]) => n);
  writeFileSync(path.join(OUT, "singular-board-ui-result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === "PASS" ? 0 : 1);
}