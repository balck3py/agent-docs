import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "agent_docs_session";
export const DEFAULT_SESSION_TTL_SEC = 400 * 24 * 60 * 60; // Browser RFC max: 400 days

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (!a || !b) return false;
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function generateShareKey() {
  return crypto.randomBytes(16).toString("base64url");
}

function hmacBase64Url(secret, data) {
  return crypto.createHmac("sha256", secret).update(data, "utf8").digest("base64url");
}

export function signSessionToken(secret, { ttlSeconds = DEFAULT_SESSION_TTL_SEC, nowMs = Date.now() } = {}) {
  if (!secret || typeof secret !== "string") {
    throw new Error("SESSION_SECRET is required");
  }
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const nonce = crypto.randomBytes(12).toString("base64url");
  const payload = `${exp}.${nonce}`;
  const sig = hmacBase64Url(secret, payload);
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret, { nowMs = Date.now() } = {}) {
  if (typeof token !== "string" || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  if (!/^\d+$/.test(expStr) || !nonce || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isSafeInteger(exp) || exp <= Math.floor(nowMs / 1000)) return false;
  const expectedSig = hmacBase64Url(secret, `${expStr}.${nonce}`);
  return safeEqual(sig, expectedSig);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== "string" || !cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function extractBearerToken(req) {
  const auth = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof auth !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

export function isSecureRequest(req) {
  const proto = req?.headers?.["x-forwarded-proto"];
  if (typeof proto === "string") {
    return proto.split(",")[0].trim() === "https";
  }
  return Boolean(req?.socket?.encrypted);
}

export function buildSessionCookie(token, { secure = true, maxAge = DEFAULT_SESSION_TTL_SEC } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function buildClearSessionCookie({ secure = true } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function resolveSessionSecret(env = process.env) {
  if (env.SESSION_SECRET && typeof env.SESSION_SECRET === "string") {
    return env.SESSION_SECRET;
  }
  if (!env.OWNER_TOKEN) return null;
  // Derive a deterministic 256-bit HMAC key when SESSION_SECRET is omitted so users only configure 3 required vars.
  return crypto
    .createHmac("sha256", "agent-docs-session-v1")
    .update(`${env.GITHUB_TOKEN || ""}:${env.OWNER_TOKEN}`, "utf8")
    .digest("hex");
}

export function getAuthContext(req, env = process.env, { nowMs = Date.now() } = {}) {
  const bearer = extractBearerToken(req);
  const isAi = Boolean(bearer && env.AI_TOKEN && safeEqual(bearer, env.AI_TOKEN));

  const cookies = parseCookies(req?.headers?.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  const sessionSecret = resolveSessionSecret(env);
  const isOwner = Boolean(
    sessionToken && sessionSecret && verifySessionToken(sessionToken, sessionSecret, { nowMs })
  );

  return { isAi, isOwner, isPrivileged: isAi || isOwner };
}

export function verifyOwnerCredentials(token, env = process.env) {
  if (!env.OWNER_TOKEN || !resolveSessionSecret(env)) return false;
  return safeEqual(token, env.OWNER_TOKEN);
}

export function issueOwnerSessionCookie(req, env = process.env) {
  const secret = resolveSessionSecret(env);
  if (!secret) return null;
  const token = signSessionToken(secret);
  return buildSessionCookie(token, { secure: isSecureRequest(req) });
}
