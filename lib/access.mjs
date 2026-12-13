import { createHash, createHmac } from "node:crypto";
import { safeEqual, resolveSessionSecret, signSessionToken, verifySessionToken, buildSessionCookie, isSecureRequest } from "./session.mjs";
import { HttpError } from "./http.mjs";

// A grant is bound to a secret's digest and a set of exact slugs or project-* prefixes.
// An invalid configuration never falls back to global access.
export function members(env) {
  if (!env.DOC_ACCESS_JSON) return [];
  let records;
  try { records = JSON.parse(env.DOC_ACCESS_JSON); } catch { return []; }
  if (!Array.isArray(records)) return [];
  return records.filter(r => r && typeof r.sha256 === "string" && /^[a-f0-9]{64}$/.test(r.sha256) &&
    ["reader", "editor"].includes(r.role) && Array.isArray(r.documents) &&
    r.documents.every(s => typeof s === "string" && /^[a-z0-9]+(-[a-z0-9]+)*(-\*)?$/.test(s)));
}

export function memberByToken(env, token) {
  if (!token) return null;
  const digest = createHash("sha256").update(token).digest("hex");
  return members(env).find(m => safeEqual(m.sha256, digest));
}

function memberSecret(env, member) {
  const secret = resolveSessionSecret(env);
  if (!secret) throw new Error("Session secret required");
  return createHmac("sha256", secret).update("member:" + member.sha256).digest("hex");
}

export function memberByCookie(env, value) {
  if (!value?.startsWith("member:")) return null;
  return members(env).find(m => verifySessionToken(value.slice(7), memberSecret(env, m)));
}

export function memberCookie(req, env, member) {
  const ttlSeconds = 12 * 3600;
  const signed = signSessionToken(memberSecret(env, member), { ttlSeconds });
  return buildSessionCookie("member:" + signed, { secure: isSecureRequest(req), maxAge: ttlSeconds });
}

export function permitted(auth, slug) {
  return auth.isPrivileged || !!auth.member?.documents.some(pattern =>
    pattern.endsWith("*") ? slug.startsWith(pattern.slice(0, -1)) : slug === pattern);
}

// A preview may point at live snapshots. Reject mutations before even
// constructing a storage client, including requests from administrators.
export function checkReadOnly(method, env) {
  const readOnly = env.DOCS_READ_ONLY === "1";
  if (readOnly && method !== "GET") {
    throw new HttpError(403, "READ_ONLY", "This deployment has read-only access to documents.");
  }
  return readOnly;
}

export function requireEdit(auth, slug) {
  if (!auth.isPrivileged && !(auth.member?.role === "editor" && permitted(auth, slug))) {
    throw new HttpError(auth.member ? 403 : 401, "WRITE_DENIED", "Editing is not allowed");
  }
}

// Only administrators manage sharing. Never pass the service's full result to a scoped client.
export function responseFor(auth, doc) {
  if (!auth.member || !permitted(auth, doc.id)) return doc;
  const { links, shareKey, shareUrl, ...visible } = doc;
  return { ...visible, isOwner: false, member: true, writable: auth.member.role === "editor" };
}
