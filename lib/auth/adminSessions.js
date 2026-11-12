import { asChanges, asIso } from "../data/normalize.js";
import { SESSION_TTL_SECONDS } from "./session.js";

/**
 * The server-side half of an administrator's session.
 *
 * A signed cookie proves who the holder is; this row proves the session is still
 * allowed to exist. Deleting the row ends that session on every instance at once,
 * which is the part a self-contained token cannot do on its own.
 *
 * `expires_at` is written by the application clock, in ISO-8601 UTC, so the same
 * comparison works on SQLite and Postgres without an engine-specific date function.
 */

// SHA-256 hash format: 64 hexadecimal characters
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

/**
 * Validates that a value is a SHA-256 hash (64 hex characters).
 * Throws if invalid to fail closed.
 */
function validateSha256Hash(value) {
  if (typeof value !== "string" || !SHA256_HEX_REGEX.test(value)) {
    throw new Error("Session token hash must be a 64-character hexadecimal string");
  }
  return value;
}

export function adminSessionWindow(now = Date.now()) {
  return {
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_SECONDS * 1000).toISOString(),
  };
}

export async function createAdminSession(db, { userId, sessionId, createdAt, expiresAt }) {
  // Validate hash format before storing
  const validatedSessionId = validateSha256Hash(sessionId);
  
  try {
    await db.run(
      "INSERT INTO admin_sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
      [validatedSessionId, userId, expiresAt, createdAt],
    );
  } catch (error) {
    // Fail closed on database errors
    throw new Error(`Failed to create admin session: ${error.message}`);
  }
}

/**
 * Returns the live row for `sessionId`, or null. The caller compares `user_id`
 * against the identity in the cookie: the row has to belong to that account, not
 * merely exist.
 */
export async function findActiveAdminSession(db, sessionId, now = Date.now()) {
  if (!sessionId) return null;
  
  // Validate hash format before querying
  validateSha256Hash(sessionId);
  
  try {
    const row = await db.get(
      "SELECT id, user_id, expires_at FROM admin_sessions WHERE id = ? AND expires_at > ?",
      [sessionId, new Date(now).toISOString()],
    );
    if (!row) return null;
    return { id: row.id, userId: row.user_id, expiresAt: asIso(row.expires_at) };
  } catch (error) {
    // Fail closed on database errors
    return null;
  }
}

export async function deleteAdminSession(db, sessionId) {
  if (!sessionId) return 0;
  
  // Validate hash format before deleting
  validateSha256Hash(sessionId);
  
  try {
    return asChanges(await db.run("DELETE FROM admin_sessions WHERE id = ?", [sessionId]));
  } catch (error) {
    // Fail closed on database errors
    throw new Error(`Failed to delete admin session: ${error.message}`);
  }
}

/**
 * Housekeeping for the row that only ever grows: an administrator who signs in
 * from several devices, or who never clicks sign-out, must not leave expired rows
 * behind forever. Called on sign-in, never on a request path that has to succeed.
 */
export async function pruneExpiredAdminSessions(db, now = Date.now()) {
  try {
    return asChanges(
      await db.run("DELETE FROM admin_sessions WHERE expires_at <= ?", [
        new Date(now).toISOString(),
      ]),
    );
  } catch (error) {
    // Housekeeping is best-effort; log but don't throw
    console.error("Failed to prune expired admin sessions:", error.message);
    return 0;
  }
}
