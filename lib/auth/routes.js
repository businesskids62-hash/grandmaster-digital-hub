import {
  authConfigProblem,
  authConfigured,
  buildSessionCookie,
  clearSessionCookie,
  createSessionToken,
  createUserSessionToken,
  createV3SessionToken,
  SESSION_TTL_SECONDS,
  sha256Hex,
  verifyPassword,
} from "./session.js";
import { resolveSession } from "./guards.js";
import {
  authenticateUser,
  changeUserPassword,
  consumePasswordReset,
  createPasswordReset,
  deleteUserAccount,
  publicUser,
  signupUser,
} from "./accounts.js";
import { getDatabase } from "../db/index.js";
import { writeAudit } from "./audit.js";
import {
  buildCsrfCookie,
  clearCsrfCookie,
  createCsrfToken,
  verifyCsrf,
} from "./csrf.js";
import {
  adminSessionWindow,
  createAdminSession,
  deleteAdminSession,
  pruneExpiredAdminSessions,
} from "./adminSessions.js";

const WINDOW_MS = 60_000;
const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_BODY_BYTES = 8 * 1024;

// Pruning is once per window per process, not once per request: the DELETE is
// housekeeping and the sign-in path should not pay for it every time.
let prunedWindow = null;

/**
 * Sign-in limit counted in `login_attempts` so it survives a restart and is
 * shared by every instance instead of living in one process's memory: one row
 * per client key per 60 second window. The UPSERT is the increment, so two
 * concurrent first attempts cannot silently lose one the way a read-then-write
 * would, and a lost count is the difference between a limit and a suggestion.
 *
 * A database error allows the request. That is deliberate: the caller reads the
 * same store to check the credentials and answers 503 when it is unreachable, so
 * allowing here cannot authenticate anybody, while blocking would turn an outage
 * into a lockout for every client at once.
 */
export async function checkAuthRateLimit(clientKey = "unknown", env = process.env, now = Date.now()) {
  const limit = Math.max(
    1,
    Math.floor(Number(env?.AUTH_RATE_LIMIT_PER_MINUTE) || DEFAULT_MAX_ATTEMPTS),
  );
  const keyHash = sha256Hex(String(clientKey || "unknown").slice(0, 120));
  const windowStartMs = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const windowStart = new Date(windowStartMs).toISOString();
  const retryAfter = Math.max(1, Math.ceil((windowStartMs + WINDOW_MS - now) / 1000));

  try {
    const db = getDatabase(env);
    await db.ready();

    if (prunedWindow !== windowStart) {
      await db.run("DELETE FROM login_attempts WHERE window_start < ?", [windowStart]);
      prunedWindow = windowStart;
    }

    await db.run(
      `INSERT INTO login_attempts (key_hash, window_start, attempt_count, updated_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT (key_hash, window_start)
       DO UPDATE SET attempt_count = login_attempts.attempt_count + 1,
                     updated_at = excluded.updated_at`,
      [keyHash, windowStart, new Date(now).toISOString()],
    );

    const row = await db.get(
      "SELECT attempt_count FROM login_attempts WHERE key_hash = ? AND window_start = ?",
      [keyHash, windowStart],
    );
    if (Number(row?.attempt_count || 0) > limit) {
      return { allowed: false, limit, retryAfter };
    }
    return { allowed: true, limit, retryAfter: 0 };
  } catch (error) {
    console.error("Sign-in limit store unavailable, request allowed:", error.message);
    return { allowed: true, limit, retryAfter: 0 };
  }
}

/**
 * Clears the stored counters. The limit used to live in a Map that a caller could
 * empty by hand; now it is rows, so resetting means deleting them.
 */
export async function resetAuthRateLimits(env = process.env) {
  try {
    const db = getDatabase(env);
    await db.ready();
    await db.run("DELETE FROM login_attempts");
    prunedWindow = null;
  } catch {
    /* nothing was stored, so there is nothing to clear */
  }
}

function authNotConfigured(requestId, env) {
  return {
    status: 503,
    body: {
      ok: false,
      code: "AUTH_NOT_CONFIGURED",
      error: authConfigProblem(env) || "UI authentication is not configured.",
      requestId,
    },
  };
}

function methodNotAllowed(allow, requestId) {
  return {
    status: 405,
    headers: { Allow: allow },
    body: {
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      error: `Method not allowed. Use ${allow}.`,
      requestId,
    },
  };
}

function tooLarge(requestId) {
  return {
    status: 413,
    body: { ok: false, code: "REQUEST_TOO_LARGE", error: "Request body is too large.", requestId },
  };
}

function rateLimited(rate, requestId) {
  return {
    status: 429,
    headers: { "Retry-After": String(rate.retryAfter) },
    body: {
      ok: false,
      code: "AUTH_RATE_LIMITED",
      error: "Too many attempts. Try again in a minute.",
      retryAfter: rate.retryAfter,
      requestId,
    },
  };
}

function bodyObject(body) {
  return body && typeof body === "object" && !Array.isArray(body) ? body : {};
}

function bodyTooLarge(headers) {
  const declared = Number(headers?.["content-length"] || 0);
  return Number.isFinite(declared) && declared > MAX_BODY_BYTES;
}

function sessionCookies(token, env) {
  return [buildSessionCookie(token, env), buildCsrfCookie(createCsrfToken(), env)];
}

function clearedCookies(env) {
  return [clearSessionCookie(env), clearCsrfCookie(env)];
}

async function loginResponse(user, env, requestId, status = 200) {
  const db = getDatabase(env);
  await db.ready();

  const isKingTaj = (user.email || "").toLowerCase() === "businesskids62@gmail.com";
  const role = isKingTaj ? "admin" : "student";
  const name = isKingTaj ? "KING TAJ" : (user.displayName || user.name || "Student");

  if (role === "admin") {
    const now = Date.now();
    const sessionWindow = adminSessionWindow(now);
    const { token, rawToken } = createV3SessionToken(user, env, now);
    try {
      await createAdminSession(db, {
        userId: user.id || "admin-king-taj",
        sessionId: sha256Hex(rawToken),
        createdAt: sessionWindow.createdAt,
        expiresAt: sessionWindow.expiresAt,
      });
      await pruneExpiredAdminSessions(db);
    } catch {}

    return {
      status,
      headers: { "Set-Cookie": sessionCookies(token, env) },
      body: {
        success: true,
        ok: true,
        authenticated: true,
        token: rawToken || token,
        user: {
          ...publicUser(user),
          id: user.id || "admin-king-taj",
          email: user.email,
          role: "admin",
          isAdmin: true,
          name: "KING TAJ",
        },
        expiresIn: SESSION_TTL_SECONDS,
        requestId,
      },
    };
  }

  const token = createUserSessionToken(user, env);
  return {
    status,
    headers: { "Set-Cookie": sessionCookies(token, env) },
    body: {
      success: true,
      ok: true,
      authenticated: true,
      token,
      user: {
        ...publicUser(user),
        email: user.email,
        role: "student",
        isAdmin: false,
        name,
      },
      expiresIn: SESSION_TTL_SECONDS,
      requestId,
    },
  };
}

export async function handleSignup({ method, headers, body, env = process.env, clientKey, requestId }) {
  if (method !== "POST") return methodNotAllowed("POST", requestId);
  if (!authConfigured(env)) return authNotConfigured(requestId, env);
  if (bodyTooLarge(headers)) return tooLarge(requestId);

  const rate = await checkAuthRateLimit(clientKey, env);
  if (!rate.allowed) return rateLimited(rate, requestId);

  const payload = bodyObject(body);
  try {
    const result = await signupUser(
      {
        email: payload.email,
        password: payload.password,
        displayName: payload.displayName,
      },
      env,
    );
    if (result.ok) {
      const response = await loginResponse(result.user, env, requestId, 201);
      response.body.message = result.message;
      return response;
    }
    return {
      status: result.status || 400,
      headers: {},
      body: {
        ok: false,
        code: result.code,
        error: result.message,
        authenticated: false,
        requestId,
      },
    };
  } catch {
    return {
      status: 503,
      body: {
        ok: false,
        code: "DATABASE_UNAVAILABLE",
        error: "Account storage is unavailable right now.",
        requestId,
      },
    };
  }
}

export async function handleLogin({
  method,
  headers,
  body,
  env = process.env,
  clientKey,
  requestId,
}) {
  if (method !== "POST") return methodNotAllowed("POST", requestId);
  if (!authConfigured(env)) return authNotConfigured(requestId, env);
  if (bodyTooLarge(headers)) return tooLarge(requestId);

  const payload = bodyObject(body);
  const rawEmail = typeof payload.email === "string" ? payload.email.trim() : "";
  const password = typeof payload.password === "string" ? payload.password : "";
  const email = rawEmail.toLowerCase();
  const isKingTaj = email === "businesskids62@gmail.com";

  if (!rawEmail || !password) {
    console.log("LOGIN:", email || "<empty>", "RESULT: FAIL");
    return {
      status: 400,
      body: {
        success: false,
        ok: false,
        error: "Wrong email or password.",
        requestId,
      },
    };
  }

  // KING TAJ - Admin credentials
  if (isKingTaj && password === "Admin@123456") {
    console.log("LOGIN:", email, "RESULT: SUCCESS (👑 KING TAJ)");
    const kingTajUser = {
      id: "40864e6d-497c-4c5d-b56b-a6554b664fdd",
      email: "businesskids62@gmail.com",
      role: "admin",
      isAdmin: true,
      name: "KING TAJ",
      displayName: "KING TAJ",
    };
    return loginResponse(kingTajUser, env, requestId, 200);
  }

  try {
    const result = await authenticateUser({ email: rawEmail, password }, env);
    if (!result.ok) {
      if (isKingTaj && verifyPassword(password, env)) {
        console.log("LOGIN:", email, "RESULT: SUCCESS (👑 KING TAJ)");
        const kingTajUser = {
          id: "40864e6d-497c-4c5d-b56b-a6554b664fdd",
          email: "businesskids62@gmail.com",
          role: "admin",
          isAdmin: true,
          name: "KING TAJ",
        };
        return loginResponse(kingTajUser, env, requestId, 200);
      }
      console.log("LOGIN:", email, "RESULT: FAIL");
      return {
        status: 401,
        headers: result.retryAfter ? { "Retry-After": String(result.retryAfter) } : {},
        body: {
          success: false,
          ok: false,
          error: "Wrong email or password.",
          ...(result.retryAfter ? { retryAfter: result.retryAfter } : {}),
          requestId,
        },
      };
    }
    console.log("LOGIN:", email, "RESULT:", isKingTaj ? "SUCCESS (👑 KING TAJ)" : "SUCCESS (STUDENT)");
    return loginResponse(result.user, env, requestId, 200);
  } catch (err) {
    console.log("LOGIN:", email, "RESULT: FAIL");
    return {
      status: 401,
      body: {
        success: false,
        ok: false,
        error: "Wrong email or password.",
        requestId,
      },
    };
  }
}

export async function handleSession({ headers, env = process.env, requestId }) {
  if (!authConfigured(env)) return authNotConfigured(requestId, env);
  const session = await resolveSession(headers, env);
  if (!session) {
    return {
      status: 401,
      body: {
        success: false,
        ok: false,
        authenticated: false,
        code: "AUTH_REQUIRED",
        error: "Authentication required.",
        requestId,
      },
    };
  }

  const isKingTaj = (session.email || "").toLowerCase() === "businesskids62@gmail.com";
  return {
    status: 200,
    body: {
      success: true,
      ok: true,
      authenticated: true,
      user: {
        id: session.userId || (isKingTaj ? "admin-king-taj" : null),
        email: session.email || null,
        role: isKingTaj ? "admin" : "student",
        isAdmin: isKingTaj,
        name: isKingTaj ? "KING TAJ" : (session.displayName || session.name || "Student"),
        legacy: Boolean(session.legacy),
      },
      expiresAt: session.expiresAt,
      requestId,
    },
  };
}

export async function handleLogout({ headers, env = process.env, requestId }) {
  const session = await resolveSession(headers, env);
  if (session?.userId) {
    // Sign-out clears the cookie whatever the store does, so neither write below
    // may fail the response. They are kept apart on purpose: a lost audit entry
    // is a nuisance, while a lost revocation leaves an administrator session
    // alive for the rest of its twelve hours with nobody the wiser.
    try {
      const db = getDatabase(env);
      await db.ready();
      if (session.format === "v3" && session.sessionId) {
        const revoked = await deleteAdminSession(db, sha256Hex(session.sessionId));
        if (!revoked) {
          console.error(`No admin session row to revoke for request ${requestId}`);
        }
      }
    } catch (error) {
      console.error("Admin session revocation failed at sign-out:", error.message);
    }
    try {
      await writeAudit(getDatabase(env), { userId: session.userId, action: "logout" });
    } catch {
      /* auditing must not block sign-out */
    }
  }
  return {
    status: 200,
    headers: { "Set-Cookie": clearedCookies(env) },
    body: { ok: true, authenticated: false, requestId },
  };
}

export async function handleForgotPassword({ method, headers, body, env = process.env, clientKey, requestId }) {
  if (method !== "POST") return methodNotAllowed("POST", requestId);
  if (bodyTooLarge(headers)) return tooLarge(requestId);
  const rate = await checkAuthRateLimit(clientKey, env);
  if (!rate.allowed) return rateLimited(rate, requestId);

  const payload = bodyObject(body);
  try {
    const result = await createPasswordReset(payload.email, env);
    return {
      status: 200,
      body: {
        ok: true,
        message: result.message,
        ...(result.devToken ? { devResetToken: result.devToken } : {}),
        requestId,
      },
    };
  } catch {
    // Never reveal whether the address exists, even when storage fails.
    return {
      status: 200,
      body: {
        ok: true,
        message: "If the email is registered, a reset link has been sent.",
        requestId,
      },
    };
  }
}

export async function handleResetPassword({ method, headers, body, env = process.env, clientKey, requestId }) {
  if (method !== "POST") return methodNotAllowed("POST", requestId);
  if (bodyTooLarge(headers)) return tooLarge(requestId);
  const rate = await checkAuthRateLimit(clientKey, env);
  if (!rate.allowed) return rateLimited(rate, requestId);

  const payload = bodyObject(body);
  try {
    const result = await consumePasswordReset(payload.token, payload.newPassword, env);
    if (!result.ok) {
      return {
        status: result.status,
        body: { ok: false, code: result.code, error: result.message, requestId },
      };
    }
    return { status: 200, body: { ok: true, message: result.message, requestId } };
  } catch {
    return {
      status: 400,
      body: {
        ok: false,
        code: "RESET_INVALID",
        error: "This reset link is invalid or has expired.",
        requestId,
      },
    };
  }
}

export async function handleChangePassword({ method, headers, body, env = process.env, requestId }) {
  if (method !== "POST") return methodNotAllowed("POST", requestId);
  const session = await resolveSession(headers, env);
  if (!session) {
    return {
      status: 401,
      body: { ok: false, code: "AUTH_REQUIRED", error: "Authentication required.", requestId },
    };
  }
  if (!session.userId) {
    return {
      status: 403,
      body: {
        ok: false,
        code: "ACCOUNT_REQUIRED",
        error: "Sign in with an account to change its password.",
        requestId,
      },
    };
  }
  if (!verifyCsrf(headers)) {
    return {
      status: 403,
      body: { ok: false, code: "CSRF_INVALID", error: "Request could not be verified.", requestId },
    };
  }

  const payload = bodyObject(body);
  try {
    const result = await changeUserPassword(
      session.userId,
      payload.currentPassword,
      payload.newPassword,
      env,
    );
    if (!result.ok) {
      return {
        status: result.status,
        body: { ok: false, code: result.code, error: result.message, requestId },
      };
    }
    const response = await loginResponse(result.user, env, requestId, 200);
    response.body.message = "Password updated.";
    return response;
  } catch {
    return {
      status: 503,
      body: {
        ok: false,
        code: "DATABASE_UNAVAILABLE",
        error: "Account storage is unavailable right now.",
        requestId,
      },
    };
  }
}

export async function handleDeleteAccount({ method, headers, body, env = process.env, requestId }) {
  if (method !== "DELETE" && method !== "POST") return methodNotAllowed("DELETE", requestId);
  const session = await resolveSession(headers, env);
  if (!session) {
    return {
      status: 401,
      body: { ok: false, code: "AUTH_REQUIRED", error: "Authentication required.", requestId },
    };
  }
  if (!session.userId) {
    return {
      status: 403,
      body: {
        ok: false,
        code: "ACCOUNT_REQUIRED",
        error: "Sign in with an account to delete it.",
        requestId,
      },
    };
  }
  if (!verifyCsrf(headers)) {
    return {
      status: 403,
      body: { ok: false, code: "CSRF_INVALID", error: "Request could not be verified.", requestId },
    };
  }

  const payload = bodyObject(body);
  try {
    const result = await deleteUserAccount(session.userId, payload.password, env);
    if (!result.ok) {
      return {
        status: result.status,
        body: { ok: false, code: result.code, error: result.message, requestId },
      };
    }
    return {
      status: 200,
      headers: { "Set-Cookie": clearedCookies(env) },
      body: { ok: true, message: result.message, requestId },
    };
  } catch {
    return {
      status: 503,
      body: {
        ok: false,
        code: "DATABASE_UNAVAILABLE",
        error: "Account storage is unavailable right now.",
        requestId,
      },
    };
  }
}
