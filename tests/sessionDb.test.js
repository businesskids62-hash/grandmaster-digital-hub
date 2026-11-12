import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "grandmaster-sessiondb-"));
process.env.GRANDMASTER_DATA_DIR = dataDir;
process.env.GRANDMASTER_DB_PATH = path.join(dataDir, "sessiondb.db");
process.env.GRANDMASTER_SESSION_SECRET =
  "sessiondb-session-secret-0123456789abcdef0123456789";
process.env.ADMIN_EMAIL = "admin@example.com";
process.env.ADMIN_PASSWORD = "admin-password-12345678";
process.env.AUTH_RATE_LIMIT_PER_MINUTE = "1000";
process.env.BCRYPT_ROUNDS = "4";
process.env.GRANDMASTER_LOG_SILENT = "1";
delete process.env.VERCEL;
delete process.env.NODE_ENV;
delete process.env.DATABASE_URL;

const env = { ...process.env };

const { getDatabase, closeDatabase } = await import("../lib/db/index.js");
const {
  checkAuthRateLimit,
  handleChangePassword,
  handleLogin,
  handleLogout,
  handleSession,
  handleSignup,
  resetAuthRateLimits,
} = await import("../lib/auth/routes.js");
const { handleAcademy } = await import("../lib/api/academy.js");
const {
  SESSION_COOKIE_NAME,
  createUserSessionToken,
  sha256Hex,
  verifySessionToken,
} = await import("../lib/auth/session.js");

const WINDOW_MS = 60_000;

function cookiesFrom(result) {
  const raw = result?.headers?.["Set-Cookie"];
  const pairs = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  const session = pairs.find((entry) => entry.startsWith(`${SESSION_COOKIE_NAME}=`));
  const csrf = pairs.find((entry) => entry.startsWith("gm_csrf="));
  assert.ok(session, "a gm_session cookie must be issued");
  return {
    token: session.split(";")[0].slice(`${SESSION_COOKIE_NAME}=`.length),
    csrf: csrf ? csrf.split(";")[0].slice("gm_csrf=".length) : "",
    header: pairs.map((entry) => entry.split(";")[0]).join("; "),
  };
}

function cookieHeader({ token, csrf }) {
  return csrf
    ? `${SESSION_COOKIE_NAME}=${token}; gm_csrf=${csrf}`
    : `${SESSION_COOKIE_NAME}=${token}`;
}

async function readIdentity() {
  return getDatabase(env).get("SELECT id, session_version FROM users WHERE email = ?", [
    env.ADMIN_EMAIL,
  ]);
}

/** The admin is created by the boot seed; no separate bootstrap step exists. */
async function adminLogin(
  clientKey = "sessiondb-admin",
  password = env.ADMIN_PASSWORD,
) {
  const result = await handleLogin({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { email: env.ADMIN_EMAIL, password },
    env,
    clientKey,
    requestId: "sessiondb-login",
  });
  assert.equal(result.status, 200, `admin sign-in must work: ${JSON.stringify(result.body)}`);
  const cookies = cookiesFrom(result);
  const claim = verifySessionToken(cookies.token, env);
  assert.ok(claim, "the issued cookie must verify");
  return { ...cookies, claim, result };
}

after(async () => {
  await closeDatabase();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("an admin sign-in issues v3 and stores the token hash, never the token", async () => {
  await resetAuthRateLimits(env);
  const { token, claim } = await adminLogin();
  assert.equal(claim.format, "v3", "an administrator must get a revocable claim");

  const db = getDatabase(env);
  const admin = await readIdentity();
  const hash = sha256Hex(claim.sessionId);
  const row = await db.get(
    "SELECT id, user_id, expires_at, created_at FROM admin_sessions WHERE id = ?",
    [hash],
  );
  assert.ok(row, "a row keyed by SHA-256(raw token) must exist");
  assert.equal(row.user_id, admin.id, "the row must belong to the signing-in account");
  assert.equal(
    Date.parse(row.expires_at) - Date.parse(row.created_at),
    12 * 60 * 60 * 1000,
    "the row must live exactly as long as the cookie claims",
  );

  const all = await db.all("SELECT id, user_id FROM admin_sessions");
  assert.ok(!all.some((entry) => entry.id === claim.sessionId), "no row may key the raw token");
  assert.ok(
    !JSON.stringify(all).includes(claim.sessionId),
    "the raw token must not appear anywhere in the table",
  );
});

test("deleting the row ends a live cookie without signing the holder out", async () => {
  await resetAuthRateLimits(env);
  const cookies = await adminLogin();
  const headers = { cookie: cookieHeader(cookies) };

  const before = await handleSession({ headers, env, requestId: "sessiondb-live" });
  assert.equal(before.status, 200, "a fresh admin session must resolve");
  assert.equal(before.body.user.role, "admin");

  await getDatabase(env).run("DELETE FROM admin_sessions");

  const afterDelete = await handleSession({ headers, env, requestId: "sessiondb-killed" });
  assert.equal(afterDelete.status, 401, "the row, not the signature, is the authority");
  assert.equal(afterDelete.body.code, "AUTH_REQUIRED");

  const write = await handleAcademy({
    method: "POST",
    path: "lessons/lesson-trading-basics-1/complete",
    headers: { ...headers, "x-csrf-token": cookies.csrf },
    body: {},
    env,
    requestId: "sessiondb-killed-write",
  });
  assert.equal(write.status, 401, "a revoked cookie must not reach a write either");
});

test("sign-out deletes the row and clears both cookies", async () => {
  await resetAuthRateLimits(env);
  const cookies = await adminLogin();
  const headers = { cookie: cookieHeader(cookies) };

  const result = await handleLogout({ headers, env, requestId: "sessiondb-logout" });
  assert.equal(result.status, 200);
  const cleared = (Array.isArray(result.headers["Set-Cookie"])
    ? result.headers["Set-Cookie"]
    : [result.headers["Set-Cookie"]]
  ).join("\n");
  assert.match(cleared, /gm_session=;/, "the session cookie must be expired");
  assert.match(cleared, /gm_csrf=;/, "the CSRF cookie must be expired");

  const rows = await getDatabase(env).all("SELECT id FROM admin_sessions");
  assert.equal(rows.length, 0, "sign-out must leave no live row behind");
  assert.equal(
    (await handleSession({ headers, env, requestId: "sessiondb-after-logout" })).status,
    401,
    "the signed-out cookie must not still work",
  );
});

test("a session row survives a restart", async () => {
  await resetAuthRateLimits(env);
  const cookies = await adminLogin();

  await closeDatabase();
  const reopened = getDatabase(env);
  const rows = await reopened.all("SELECT id, user_id FROM admin_sessions");
  assert.equal(rows.length, 1, "the row must live on disk, not in process memory");
  assert.equal(
    rows[0].id,
    sha256Hex(cookies.claim.sessionId),
    "the reopened handle must find the same hash",
  );

  const session = await handleSession({
    headers: { cookie: cookieHeader(cookies) },
    env,
    requestId: "sessiondb-restarted",
  });
  assert.equal(session.status, 200, "an admin must stay signed in across a restart");
  assert.equal(session.body.user.email, env.ADMIN_EMAIL);
});

test("a v2 claim cannot hold an administrator session", async () => {
  await resetAuthRateLimits(env);
  const admin = await readIdentity();
  assert.ok(admin, "the boot seed must have created the admin");

  const v2 = createUserSessionToken({ id: admin.id, sessionVersion: admin.session_version }, env);
  assert.ok(v2.startsWith("v2."), "a v2 claim is what an un-upgraded token looks like");

  const session = await handleSession({
    headers: { cookie: `${SESSION_COOKIE_NAME}=${v2}` },
    env,
    requestId: "sessiondb-v2-admin",
  });
  assert.equal(
    session.status,
    401,
    "a token with no row behind it must not serve an admin, or it outlives revocation",
  );
});

test("an administrator pays for CSRF on an academy write", async () => {
  await resetAuthRateLimits(env);
  const cookies = await adminLogin();
  const cookie = cookieHeader(cookies);

  const missing = await handleAcademy({
    method: "POST",
    path: "lessons/lesson-trading-basics-1/complete",
    headers: { cookie },
    body: {},
    env,
    requestId: "sessiondb-csrf-missing",
  });
  assert.equal(missing.status, 403, "a v3 cookie must not be exempt from CSRF");
  assert.equal(missing.body.code, "CSRF_INVALID");

  const mismatched = await handleAcademy({
    method: "POST",
    path: "lessons/lesson-trading-basics-1/complete",
    headers: { cookie, "x-csrf-token": sha256Hex("not-the-cookie") },
    body: {},
    env,
    requestId: "sessiondb-csrf-mismatch",
  });
  assert.equal(mismatched.status, 403);

  const honest = await handleAcademy({
    method: "GET",
    path: "courses",
    headers: { cookie },
    env,
    requestId: "sessiondb-csrf-read",
  });
  assert.equal(honest.status, 200, "reads need no token");
});

test("a learner signs up on v2 and needs no admin session row", async () => {
  await resetAuthRateLimits(env);
  const email = "learner.sessiondb@example.com";

  const signup = await handleSignup({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { email, password: "learner-password-123" },
    env,
    clientKey: "sessiondb-learner",
    requestId: "sessiondb-signup",
  });
  assert.equal(signup.status, 201, `signup must answer 201: ${JSON.stringify(signup.body)}`);
  const cookies = cookiesFrom(signup);
  assert.equal(
    verifySessionToken(cookies.token, env).format,
    "v2",
    "a learner has no row to revoke against, so the self-contained claim is the honest one",
  );

  const session = await handleSession({
    headers: { cookie: cookieHeader(cookies) },
    env,
    requestId: "sessiondb-learner",
  });
  assert.equal(session.status, 200);
  assert.equal(session.body.user.role, "student");

  const rows = await getDatabase(env).all("SELECT id FROM admin_sessions WHERE user_id = ?", [
    session.body.user.id,
  ]);
  assert.equal(rows.length, 0, "a learner must not create admin_sessions rows");

  const wrongRole = await handleAcademy({
    method: "GET",
    path: "courses",
    headers: { cookie: cookieHeader(cookies) },
    env,
    requestId: "sessiondb-learner-academy",
  });
  assert.equal(wrongRole.status, 200, "a learner is the academy's intended audience");
});

test("the sign-in limit counts per client, lives in the table, and rolls over", async () => {
  await resetAuthRateLimits(env);
  const limited = { ...env, AUTH_RATE_LIMIT_PER_MINUTE: "3" };
  const windowStart = Math.floor(Date.now() / WINDOW_MS) * WINDOW_MS;
  const now = windowStart + 1_000;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const rate = await checkAuthRateLimit("burst-a", limited, now + attempt);
    assert.equal(rate.allowed, true, `attempt ${attempt + 1} of 3 must pass`);
  }

  const blocked = await checkAuthRateLimit("burst-a", limited, now + 3);
  assert.equal(blocked.allowed, false, "the fourth attempt crosses the limit");
  assert.ok(
    blocked.retryAfter > 0 && blocked.retryAfter <= 60,
    `retryAfter must count down to the window edge, got ${blocked.retryAfter}`,
  );

  const stored = await getDatabase(env).get(
    "SELECT attempt_count FROM login_attempts WHERE key_hash = ? AND window_start = ?",
    [sha256Hex("burst-a"), new Date(windowStart).toISOString()],
  );
  assert.equal(
    Number(stored?.attempt_count),
    4,
    "the count must be rows in the table, not a per-process tally",
  );

  const other = await checkAuthRateLimit("burst-b", limited, now + 4);
  assert.equal(other.allowed, true, "another client must not inherit the block");

  const nextWindow = await checkAuthRateLimit("burst-a", limited, now + WINDOW_MS + 1);
  assert.equal(nextWindow.allowed, true, "the next window starts clean");

  const stale = await getDatabase(env).all(
    "SELECT window_start FROM login_attempts WHERE key_hash = ?",
    [sha256Hex("burst-a")],
  );
  assert.equal(stale.length, 1, "a spent window must be pruned, not accumulate forever");
});

test("an administrator can change their own password", async () => {
  await resetAuthRateLimits(env);
  const cookies = await adminLogin();
  const headers = {
    cookie: cookieHeader(cookies),
    "x-csrf-token": cookies.csrf,
  };
  const newPassword = "changed-admin-password-12345";

  const missingCsrf = await handleChangePassword({
    method: "POST",
    headers: { cookie: cookieHeader(cookies) },
    body: { currentPassword: env.ADMIN_PASSWORD, newPassword },
    env,
    requestId: "sessiondb-change-no-csrf",
  });
  assert.equal(missingCsrf.status, 403, "a revocable cookie is not a CSRF exemption");

  const changed = await handleChangePassword({
    method: "POST",
    headers,
    body: { currentPassword: env.ADMIN_PASSWORD, newPassword },
    env,
    requestId: "sessiondb-change",
  });
  assert.equal(
    changed.status,
    200,
    `an admin must be able to change their own password: ${JSON.stringify(changed.body)}`,
  );

  const fresh = cookiesFrom(changed);
  assert.equal(verifySessionToken(fresh.token, env).format, "v3", "a new row must back the new cookie");
  assert.equal(
    (await handleSession({ headers: { cookie: cookieHeader(cookies) }, env })).status,
    401,
    "the old cookie must die with the version it was signed at",
  );
  assert.equal(
    (await handleSession({ headers: { cookie: cookieHeader(fresh) }, env })).status,
    200,
    "the replacement cookie must work",
  );

  const oldPassword = await handleLogin({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
    env,
    clientKey: "sessiondb-old-password",
    requestId: "sessiondb-old-login",
  });
  assert.equal(oldPassword.status, 401, "the replaced password must not sign in");

  const withNew = await adminLogin("sessiondb-new-password", newPassword);
  assert.equal(withNew.claim.format, "v3");
});
