import { randomUUID } from "node:crypto";
import { hashPassword, passwordProblem } from "./passwords.js";
import { repositoriesFor } from "../data/index.js";

export const ADMIN_BOOTSTRAP_CODES = {
  OK: "ADMIN_BOOTSTRAPPED",
  WEAK_PASSWORD: "WEAK_PASSWORD",
  EXISTS: "ADMIN_EXISTS",
  STORAGE_ERROR: "STORAGE_ERROR",
  USAGE_INVALID: "USAGE_INVALID",
  USER_NOT_FOUND: "USER_NOT_FOUND",
};

export async function provisionAdmin(db, { email, password, env } = {}) {
  const normalized = String(email ?? "").trim().toLowerCase();
  if (!normalized) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.USAGE_INVALID };
  }

  const passwordIssue = passwordProblem(password);
  if (passwordIssue) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.WEAK_PASSWORD };
  }

  const users = repositoriesFor(db).users;
  const existingId = await users.findIdByEmail(normalized);
  if (existingId) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.EXISTS };
  }

  const id = randomUUID();
  const stamp = new Date().toISOString();
  const passwordHash = hashPassword(password, env);

  try {
    await users.create({
      id,
      email: normalized,
      passwordHash,
      role: "admin",
      displayName: null,
      createdAt: stamp,
      updatedAt: stamp,
    });
  } catch {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.STORAGE_ERROR };
  }

  return { ok: true, code: ADMIN_BOOTSTRAP_CODES.OK };
}

export async function resetAdminPassword(db, { email, password, env } = {}) {
  const normalized = String(email ?? "").trim().toLowerCase();
  if (!normalized) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.USAGE_INVALID };
  }

  const passwordIssue = passwordProblem(password);
  if (passwordIssue) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.WEAK_PASSWORD };
  }

  const users = repositoriesFor(db).users;
  const existingId = await users.findIdByEmail(normalized);
  if (!existingId) {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.USER_NOT_FOUND };
  }

  const passwordHash = hashPassword(password, env);
  try {
    await users.updatePassword(existingId, passwordHash, new Date().toISOString());
  } catch {
    return { ok: false, code: ADMIN_BOOTSTRAP_CODES.STORAGE_ERROR };
  }

  return { ok: true, code: ADMIN_BOOTSTRAP_CODES.OK };
}