// Single Dashboard PRO MAX — real headless Edge verification (360px + desktop).
// Public DEMO route, no login, no network calls expected from the page itself.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = "D:/Grandmaster_Digital_Hub";
const OUT = path.join(ROOT, ".launch-evidence");
const PROFILE = "D:/gm-launch-evidence/edge-profile-sdashboard";
const BASE = "http://localhost:5173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const WARNING = "DEMO ONLY - Ye real trading / real live price NAHI hai. Sirf seekhne ke liye.";
mkdirSync(OUT, { recursive: true });

const t0 = Date.now();
const result = {
  startedAt: new Date().toISOString(),
  url: `${BASE}/single-dashboard`,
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

async function shot(name) {
  await page.screenshot({ path: path.join(OUT, name), fullPage: true, animations: "disabled", timeout: 60000 });
}
async function overflow() {
  return page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
}
async function closeModal() {
  await page.click(".sd-close");
  await page.waitForSelector(".sd-overlay", { state: "detached" });
}

try {
  await page.evaluate(() => localStorage.removeItem("gm5:singleDashboard")).catch(() => {});
  const resp = await page.goto(`${BASE}/single-dashboard`, { waitUntil: "networkidle", timeout: 60000 });
  check("httpStatus", resp && resp.status() === 200, { status: resp ? resp.status() : null });
  await page.waitForSelector(".sd-chart", { timeout: 15000 });
  await page.evaluate(() => localStorage.removeItem("gm5:singleDashboard"));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sd-chart");

  const warning = (await page.textContent(".sd-warning")).replace(/\s+/g, " ").trim();
  check("warningBarExactText", warning.includes(WARNING), { text: warning });
  const top = (await page.textContent(".sd-top")).replace(/\s+/g, " ").trim();
  check("topBarBrandWhatsApp", top.includes("GRANDMASTER DIGITAL HUB") && top.includes("SINGLE DASHBOARD - PRO MAX") && top.includes("WhatsApp: +92 333 3019520"), { top });

  const clock1 = (await page.textContent(".sd-clock")).trim();
  await page.waitForTimeout(1200);
  const clock2 = (await page.textContent(".sd-clock")).trim();
  check("utcClockLive", /^\d{2}:\d{2}:\d{2} UTC$/.test(clock1) && clock1 !== clock2, { clock1, clock2 });
  const realUtc = await page.evaluate(() => ({
    clock: document.querySelector(".sd-clock").textContent.trim(),
    utc: new Date().toISOString().slice(11, 19),
  }));
  const secs = (s) => Number(s.slice(0, 2)) * 3600 + Number(s.slice(3, 5)) * 60 + Number(s.slice(6, 8));
  check("utcClockMatchesRealDate", Math.abs(secs(realUtc.clock) - secs(realUtc.utc)) <= 1, realUtc);

  const candles = await page.$$eval(".sd-candle", (els) => els.length);
  check("chart48Candles", candles === 48, { candles });
  const display = (await page.textContent(".sd-display")).replace(/\s+/g, " ").trim();
  check("priceVwapDemoDisplay", /Price: \d+\.\d{3} \(DEMO\) \| VWAP: \d+\.\d{3} \(DEMO\)/.test(display), { display });

  const ov360 = await overflow();
  check("mobileNoOverflow360", ov360.sw <= 360, ov360);
  await shot("sd-360.png");

  await page.click("text=START MISSION");
  await page.waitForSelector(".sd-mission-on");
  const mission = (await page.textContent(".sd-mission-on")).trim();
  check("startMissionShowsTime", /^Mission Started - \d{2}:\d{2}:\d{2}$/.test(mission), { mission });

  await page.click("text=AGENTS");
  await page.waitForSelector(".sd-modal");
  const agents = await page.$$eval(".sd-agent", (els) => els.length);
  check("agentsModal6Bots", agents === 6, { agents });
  await closeModal();

  await page.click("text=TELEMETRY");
  await page.waitForSelector(".sd-tele-row b");
  await page.waitForFunction(() => !document.querySelector(".sd-tele")?.textContent.includes("measuring"));
  const tele = (await page.textContent(".sd-tele")).replace(/\s+/g, " ").trim();
  const cores = await page.evaluate(() => navigator.hardwareConcurrency);
  check("telemetryRealCpu", tele.includes(`${cores} cores`), { tele, cores });
  check("telemetryLatencyMeasured", /\d+ ms \(frame delay, Date\.now diff\)/.test(tele), { tele });
  check("telemetryMemoryHonest", tele.includes("MB used JS heap") || tele.includes("N/A (browser restricted)"), { tele });
  await closeModal();

  await page.click(".sd-buy");
  await page.waitForSelector(".sd-trade-msg");
  const buyMsg = (await page.textContent(".sd-trade-msg")).replace(/\s+/g, " ").trim();
  check("buyDemoModal", /^DEMO ONLY - Real trade nahi hua\. Meter= \d+, Price= \d+\.\d{3}, Time= \d{2}:\d{2}:\d{2}$/.test(buyMsg), { buyMsg });
  await shot("sd-trade-modal.png");
  await closeModal();

  await page.click(".sd-sell");
  await page.waitForSelector(".sd-trade-msg");
  const sellMsg = (await page.textContent(".sd-trade-msg")).replace(/\s+/g, " ").trim();
  check("sellDemoModal", sellMsg.startsWith("DEMO ONLY - Real trade nahi hua."), { sellMsg });
  await closeModal();

  await page.click("text=TIMELINE");
  await page.waitForSelector(".sd-timeline");
  const tl = (await page.textContent(".sd-timeline")).replace(/\s+/g, " ").trim();
  check("timelineHasSteps", tl.includes("MISSION STARTED") && tl.includes("DEMO BUY CLICK") && tl.includes("DEMO SELL CLICK"), { tl });
  await closeModal();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("gm5:singleDashboard")));
  check("missionPersisted", stored.missionActive === true && stored.timeline.length === 3, { missionActive: stored.missionActive, steps: stored.timeline.length });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector(".sd-mission-on");
  check("missionSurvivesReload", true, { mission: (await page.textContent(".sd-mission-on")).trim() });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  const ov1440 = await overflow();
  check("desktopNoOverflow1440", ov1440.sw <= 1440, ov1440);
  await shot("sd-desktop.png");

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
  writeFileSync(path.join(OUT, "single-dashboard-ui-result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.verdict === "PASS" ? 0 : 1);
}