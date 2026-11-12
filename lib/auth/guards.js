import { getDatabase } from "../db/index.js";
import { repositoriesFor } from "../data/index.js";
import { readSessionFromHeaders, sha256Hex } from "./session.js";
import { findActiveAdminSession } from "./adminSessions.js";

const ROLES = new Set(["admin", "student"]);

/**
 * Resolves the signed cookie into an identity.
 * v1 (legacy owner) sessions map to admin. v2 sessions must match a live user
 * row whose session_version still equals the token claim.
 * v3 sessions are admin-only and require a live admin_sessions row.
 */
export async function resolveSession(headers = {}, env = process.env, now = Date.now()) {
  const base = readSessionFromHeaders(headers, env, now);
  if (!base) return null;

  if (base.format === "v1") {
    return { ...base, role: "admin", userId: null, email: null };
  }

  if (base.format === "v3") {
    // v3 sessions require admin_sessions row lookup
    try {
      const db = getDatabase(env);
      const tokenHash = sha256Hex(base.sessionId);
      const adminSession = await findActiveAdminSession(db, tokenHash, now);
      if (!adminSession) return null; // Row missing or expired

      // Verify the session belongs to the claimed user
      const user = await repositoriesFor(db).users.findSessionIdentity(base.userId);
      if (!user) return null;
      if (user.id !== adminSession.userId) return null; // Session doesn't belong to this user
      if (Number(user.sessionVersion) !== Number(base.sessionVersion)) return null;
      if (user.role !== "admin") return null; // v3 only for admins

      return {
        ...base,
        role: "admin",
        userId: user.id,
        email: user.email,
      };
    } catch {
      // Fail closed if the database cannot be read.
      return null;
    }
  }

  // v2 sessions
  try {
    const db = getDatabase(env);
    const user = await repositoriesFor(db).users.findSessionIdentity(base.userId);
    if (!user) return null;
    if (Number(user.sessionVersion) !== Number(base.sessionVersion)) return null;
    if (!ROLES.has(user.role)) return null;
    // An administrator is refused on a v2 claim rather than upgraded by it: that
    // token predates the revocable row, so honouring it would keep alive a
    // session that deleting a row cannot end. Signing in again issues a v3 claim.
    if (user.role === "admin" && base.format !== "v3") return null;
    return {
      ...base,
      role: user.role,
      userId: user.id,
      email: user.email,
    };
  } catch {
    // Fail closed if the database cannot be read.
    return null;
  }
}

export function isAdmin(session) {
  return session?.role === "admin";
}
