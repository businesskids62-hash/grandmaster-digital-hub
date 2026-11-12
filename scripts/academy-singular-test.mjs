// Academy singular test — real headless Edge at 360x740.
// Artifacts stay on D:. No C: build/cache writes. DEMO account only.
import { chromium } from "playwright-core";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = "D:/Grandmaster_Digital_Hub";
const OUT = path.join(ROOT, ".launch-evidence");
// The browser profile must live outside the Vite root: locked Edge session
// files crash the dev watcher with EBUSY.
const PROFILE = "D:/gm-launch-evidence/edge-profile";
const BASE = "http://localhost:5173";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

mkdirSync(OUT, { recursive: true });

const result = {
  startedAt: new Date().toISOString(),
  viewport: { width: 360, height: 740 },
  engine: "playwright-core + installed Microsoft Edge (headless)",
  checks: {},
  consoleErrors: [],
  pageErrors: [],
  failedRequests: [],
};

function overflowReport(page) {
  return page.evaluate(() => {
    const limit = window.innerWidth;
    const offenders = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > limit + 1 || r.left < -1)) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || "").slice(0, 60),
          left: Math.round(r.left),
          right: Math.round(r.right),
        });
      }
      if (offenders.length >= 8) break;
    }
    return {
      innerWidth: limit,
      docScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      horizontalOverflow: document.documentElement.scrollWidth > limit + 1,
      offenders,
    };
  });
}

const context = await chromium.launchPersistentContext(
  PROFILE,
  {
    executablePath: EDGE,
    headless: true,
    viewport: { width: 360, height: 740 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    args: ["--no-first-run", "--disable-extensions"],
  },
);

const page = context.pages()[0] || (await context.newPage());
page.on("console", (msg) => {
  if (msg.type() === "error") result.consoleErrors.push(msg.text().slice(0, 300));
});
page.on("pageerror", (err) => result.pageErrors.push(String(err).slice(0, 300)));
page.on("response", (res) => {
  if (res.status() >= 400) {
    result.failedRequests.push({ url: res.url(), status: res.status() });
  }
});

try {
  // ---- /kids (student entry) ----
  await page.goto(`${BASE}/kids`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForSelector(".academy", { timeout: 20000 });
  result.checks.kids = {
    url: page.url(),
    title: await page.title(),
    academyShell: await page.locator(".academy").count(),
    gen5Shell: await page.locator(".gm").count(),
    rootHtmlLength: await page.evaluate(
      () => document.getElementById("root").innerHTML.length,
    ),
    bodyTextLength: await page.evaluate(
      () => (document.body.innerText || "").trim().length,
    ),
    layout: await overflowReport(page),
  };
  await page.screenshot({ path: path.join(OUT, "kids-360.png"), fullPage: true });

  // ---- /academy (landing) ----
  await page.goto(`${BASE}/academy`, { waitUntil: "networkidle", timeout: 45000 });
  await page.waitForSelector(".academy", { timeout: 20000 });
  result.checks.academyLanding = {
    url: page.url(),
    title: await page.title(),
    rootHtmlLength: await page.evaluate(
      () => document.getElementById("root").innerHTML.length,
    ),
    layout: await overflowReport(page),
  };
  await page.screenshot({
    path: path.join(OUT, "academy-landing-360.png"),
    fullPage: true,
  });

  // ---- language / RTL controls ----
  result.checks.language = await page.evaluate(() => {
    const controls = Array.from(
      document.querySelectorAll("button, select, a, [role=button]"),
    )
      .map((el) =>
        (el.getAttribute("aria-label") || el.innerText || "").trim(),
      )
      .filter((label) => /urdu|language|زبان|اردو|english|lang/i.test(label));
    return {
      htmlDir: document.documentElement.getAttribute("dir"),
      htmlLang: document.documentElement.getAttribute("lang"),
      rtlStylesheets: Array.from(document.styleSheets).some((sheet) => {
        try {
          return Array.from(sheet.cssRules).some((rule) =>
            /\[dir=["']?rtl/.test(rule.cssText || ""),
          );
        } catch {
          return false;
        }
      }),
      languageControls: controls,
      selectCount: document.querySelectorAll("select").length,
    };
  });

  // ---- theme cycle: system -> light -> dark ----
  const themeButton = page.locator('button[aria-label^="Appearance"]');
  const themeStates = [];
  for (let i = 0; i < 3; i += 1) {
    const state = await page.evaluate(() => {
      const shell = document.querySelector(".academy");
      const cs = getComputedStyle(shell);
      return {
        dataTheme: shell.getAttribute("data-theme"),
        htmlDataTheme: document.documentElement.dataset.academyTheme || null,
        background: cs.backgroundColor,
        color: cs.color,
        storedTheme: window.localStorage.getItem("gm_academy_theme"),
      };
    });
    themeStates.push(state);
    if (i < 2) {
      await themeButton.click();
      await page.waitForTimeout(350);
    }
  }
  result.checks.theme = { states: themeStates };
  await page.screenshot({
    path: path.join(OUT, "academy-dark-360.png"),
    fullPage: true,
  });

  // ---- DEMO student account (local fixture, password never printed) ----
  const email = `demo.student.${randomBytes(3).toString("hex")}@grandmaster.local`;
  const password = `Gm-${randomBytes(12).toString("base64url")}-2026`;
  const signup = await context.request.post(`${BASE}/api/auth/signup`, {
    data: { email, password, displayName: "Demo Student" },
    headers: { "content-type": "application/json" },
  });
  result.checks.demoSignup = {
    status: signup.status(),
    email,
    passwordPrinted: false,
    body: (await signup.text()).slice(0, 200),
  };

  if (signup.status() === 201 || signup.status() === 200) {
    const cookies = [];
    for (const header of signup.headersArray()) {
      if (header.name.toLowerCase() !== "set-cookie") continue;
      const [pair] = header.value.split(";");
      const idx = pair.indexOf("=");
      cookies.push({
        name: pair.slice(0, idx),
        value: pair.slice(idx + 1),
        domain: "localhost",
        path: "/",
      });
    }
    await context.addCookies(cookies);
    result.checks.demoSignup.cookieNames = cookies.map((c) => c.name);

    await page.goto(`${BASE}/academy/courses`, {
      waitUntil: "networkidle",
      timeout: 45000,
    });
    await page.waitForTimeout(1200);
    const cards = page.locator(".ac-course-card");
    const cardCount = await cards.count();
    const cardTexts = [];
    for (let i = 0; i < Math.min(cardCount, 6); i += 1) {
      cardTexts.push((await cards.nth(i).innerText()).replace(/\s+/g, " ").slice(0, 160));
    }
    result.checks.courseCards = {
      url: page.url(),
      count: cardCount,
      texts: cardTexts,
      layout: await overflowReport(page),
      bodyTextSample: await page.evaluate(() =>
        (document.body.innerText || "").trim().slice(0, 400),
      ),
    };
    await page.screenshot({
      path: path.join(OUT, "academy-courses-360.png"),
      fullPage: true,
    });

    // open the first course to confirm lesson rows render
    if (cardCount > 0) {
      await cards.first().click();
      await page.waitForTimeout(1200);
      result.checks.courseDetail = {
        url: page.url(),
        lessonRows: await page.locator(".ac-lesson-row").count(),
        layout: await overflowReport(page),
      };
      await page.screenshot({
        path: path.join(OUT, "academy-course-detail-360.png"),
        fullPage: true,
      });
    }
  }
} catch (error) {
  result.fatalError = String(error && error.stack ? error.stack : error).slice(0, 1200);
} finally {
  result.finishedAt = new Date().toISOString();
  await context.close();
  writeFileSync(
    path.join(OUT, "academy-singular-test.json"),
    JSON.stringify(result, null, 2),
    "utf8",
  );
  console.log(JSON.stringify(result, null, 2));
}