export const MAX_CONTENT_BYTES = 2 * 1024 * 1024;
export const MAX_BODY_BYTES = MAX_CONTENT_BYTES + 128 * 1024;

export const SECURITY_HEADERS = Object.freeze({
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
});

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(Buffer.byteLength(body, "utf8")),
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(body);
}

export function sendText(res, status, text, contentType, extraHeaders = {}) {
  const body = typeof text === "string" ? text : String(text ?? "");
  const headers = {
    ...SECURITY_HEADERS,
    "Content-Type": contentType,
    "Content-Length": String(Buffer.byteLength(body, "utf8")),
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(body);
}

export function sendError(res, err) {
  if (err instanceof HttpError) {
    return sendJson(
      res,
      err.status,
      { error: { code: err.code, message: err.message } },
      { "Cache-Control": "no-store" }
    );
  }
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  const message = status >= 500 ? "Internal server error" : err?.message || "Request failed";
  return sendJson(
    res,
    status,
    { error: { code: status >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR", message } },
    { "Cache-Control": "no-store" }
  );
}

function assertPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "INVALID_JSON", "Request body must be a JSON object");
  }
  return value;
}

export async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  let preParsed;
  try {
    preParsed = req.body;
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON");
  }

  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === "object" && !Buffer.isBuffer(preParsed)) {
      const obj = assertPlainObject(preParsed);
      const size = Buffer.byteLength(JSON.stringify(obj), "utf8");
      if (size > maxBytes) {
        throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds size limit");
      }
      return obj;
    }
    const raw = Buffer.isBuffer(preParsed) ? preParsed : Buffer.from(String(preParsed), "utf8");
    if (raw.length > maxBytes) {
      throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds size limit");
    }
    const trimmed = raw.toString("utf8").trim();
    if (!trimmed) return {};
    try {
      return assertPlainObject(JSON.parse(trimmed));
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON");
    }
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds size limit");
    }
    chunks.push(buf);
  }

  if (total === 0) return {};
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  try {
    return assertPlainObject(JSON.parse(text));
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
}

export function getQuery(req) {
  if (req.query && typeof req.query === "object") {
    const normalized = {};
    for (const [k, v] of Object.entries(req.query)) {
      normalized[k] = Array.isArray(v) ? v[0] : v;
    }
    return normalized;
  }
  const url = new URL(req.url || "/", "http://localhost");
  const out = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (!(k in out)) out[k] = v;
  }
  return out;
}

export function getOrigin(req) {
  const protoHeader = req?.headers?.["x-forwarded-proto"];
  const rawProto =
    typeof protoHeader === "string"
      ? protoHeader.split(",")[0].trim().toLowerCase()
      : req?.socket?.encrypted
        ? "https"
        : "http";
  const proto = rawProto === "https" ? "https" : "http";

  const rawHost = req?.headers?.["x-forwarded-host"] || req?.headers?.host || "localhost:3000";
  const host = String(rawHost).split(",")[0].trim() || "localhost:3000";
  return `${proto}://${host}`;
}
