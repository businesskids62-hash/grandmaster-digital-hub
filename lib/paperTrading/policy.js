/**
 * Paper-trading policy. Real broker / MT5 credentials are strictly prohibited.
 * This module is the single source of truth for that rule.
 */

export const REAL_BROKER_CREDENTIALS_PROHIBITED = true;

export const FORBIDDEN_ENV_NAMES = new Set([
  "MT5_LOGIN",
  "MT5_PASSWORD",
  "MT5_SERVER",
  "MT5_ACCOUNT",
  "BROKER_API_KEY",
  "BROKER_API_SECRET",
  "BROKER_TOKEN",
  "BROKER_PASSWORD",
  "TRADING_PASSWORD",
  "EXCHANGE_API_KEY",
  "EXCHANGE_API_SECRET",
]);

const CREDENTIAL_KEY_PATTERN = /password|secret|token|api[_-]?key|login/i;

export function assertNoBrokerCredentials(env = process.env) {
  if (!REAL_BROKER_CREDENTIALS_PROHIBITED) return;
  for (const name of FORBIDDEN_ENV_NAMES) {
    const value = env?.[name];
    if (value !== undefined && String(value).trim() !== "") {
      throw new Error("REAL_BROKER_CREDENTIALS_PROHIBITED");
    }
  }
}

export function containsCredentialKey(obj) {
  if (!obj || typeof obj !== "object") return false;
  return Object.keys(obj).some((key) => CREDENTIAL_KEY_PATTERN.test(String(key)));
}

export function stripCredentialKeys(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return obj;
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (CREDENTIAL_KEY_PATTERN.test(String(key))) continue;
    out[key] = value;
  }
  return out;
}