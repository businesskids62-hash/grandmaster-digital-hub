/**
 * Permissive CORS handler for local and production Grandmaster Digital Hub.
 * Allows requests with credentials and handles preflight OPTIONS.
 */

export function getAllowedOrigins(env = process.env) {
  return ["*"];
}

export function isOriginAllowed(origin, env = process.env) {
  return true;
}

export function applyCors(req, res, env = process.env) {
  const origin = req?.headers?.origin || "*";
  res.setHeader("Access-Control-Allow-Origin", origin === "*" ? "*" : origin);
  res.setHeader("Vary", "Origin");
  if (origin !== "*") {
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,PATCH,PUT,DELETE,OPTIONS",
  );
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Grandmaster-Token, X-Request-Id, X-CSRF-Token",
  );
  res.setHeader("Access-Control-Max-Age", "86400");

  if (req?.method === "OPTIONS") {
    res.status(204).end();
    return true;
  }

  return false;
}

export function corsMiddleware(req, res, env = process.env) {
  return applyCors(req, res, env);
}

export function withCors(handler, env = process.env) {
  return async (req, res) => {
    if (applyCors(req, res, env)) return;
    return handler(req, res);
  };
}

export default corsMiddleware;
