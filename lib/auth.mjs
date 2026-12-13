import { extractBearerToken, parseCookies, SESSION_COOKIE_NAME, safeEqual, resolveSessionSecret, verifySessionToken } from "./session.mjs";
import { memberByToken, memberByCookie } from "./access.mjs";
export * from "./session.mjs";

export function getAuthContext(req, env = process.env, { nowMs = Date.now() } = {}) {
  const bearer = extractBearerToken(req);
  const isAi = Boolean(bearer && env.AI_TOKEN && safeEqual(bearer, env.AI_TOKEN));

  const cookies = parseCookies(req?.headers?.cookie);
  const sessionToken = cookies[SESSION_COOKIE_NAME];
  const sessionSecret = resolveSessionSecret(env);
  // A supplied bearer credential cannot inherit privileges from a browser cookie.
  const member = bearer ? memberByToken(env, bearer) : memberByCookie(env, sessionToken);
  if (member) return { isAi: false, isOwner: false, isPrivileged: false, member };
  const isOwner = !bearer && Boolean(
    sessionToken && sessionSecret && verifySessionToken(sessionToken, sessionSecret, { nowMs })
  );

  return { isAi, isOwner, isPrivileged: isAi || isOwner };
}
