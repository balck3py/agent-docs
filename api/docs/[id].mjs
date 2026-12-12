import { getAuthContext, issueOwnerSessionCookie } from "../../lib/auth.mjs";
import { getOrigin, getQuery, HttpError, readJsonBody, sendError, sendJson } from "../../lib/http.mjs";
import { getDocService } from "../../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    const query = getQuery(req);
    const id = query.id;
    const auth = getAuthContext(req, process.env);
    const service = getDocService(process.env);
    const origin = getOrigin(req);

    if (req.method === "GET") {
      const includeContent = query.meta !== "1";
      const doc = await service.getDoc(id, {
        isPrivileged: auth.isPrivileged,
        shareKey: query.s || null,
        version: query.v ?? null,
        includeContent,
        origin,
      });
      const headers = { "Cache-Control": "no-store" };
      if (auth.isOwner) {
        headers["Set-Cookie"] = issueOwnerSessionCookie(req, process.env);
      }
      return sendJson(res, 200, doc, headers);
    }

    if (!auth.isPrivileged) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
    }

    if (req.method === "PUT") {
      const body = await readJsonBody(req);
      const updated = await service.addVersion(id, body, { origin });
      return sendJson(res, 200, updated, { "Cache-Control": "no-store" });
    }

    if (req.method === "PATCH") {
      const body = await readJsonBody(req, 16 * 1024);
      const updated = await service.updateDocSettings(id, body, { origin });
      return sendJson(res, 200, updated, { "Cache-Control": "no-store" });
    }

    if (req.method === "DELETE") {
      const result = await service.deleteDoc(id);
      return sendJson(res, 200, result, { "Cache-Control": "no-store" });
    }

    throw new HttpError(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed`);
  } catch (err) {
    return sendError(res, err);
  }
}
