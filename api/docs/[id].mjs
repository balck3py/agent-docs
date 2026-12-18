import { suggest } from "../../lib/suggest.mjs";
import { checkReadOnly, permitted, requireEdit, responseFor } from "../../lib/access.mjs";
import { validateSlug } from "../../lib/doc-service.mjs";
import { getAuthContext, issueOwnerSessionCookie } from "../../lib/auth.mjs";
import { getOrigin, getQuery, HttpError, readJsonBody, sendError, sendJson } from "../../lib/http.mjs";
import { getDocService } from "../../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    const query = getQuery(req);
    const id = validateSlug(query.id);
    const auth = getAuthContext(req, process.env);
    const readOnly = checkReadOnly(req.method, process.env);
    const service = getDocService(process.env);
    const origin = getOrigin(req);

    if (query.state === "1") {
      requireEdit(auth, id);
      if (!["GET", "PUT"].includes(req.method)) throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use GET or PUT");
      const input = req.method === "GET" ? undefined : await readJsonBody(req, 66 * 1024);
      return sendJson(res, 200, await service.appState(id, input), { "Cache-Control": "no-store" });
    }

    if (req.method === "POST" && query.suggest === "1") {
      if (!auth.isOwner || req.headers["x-agent-docs"] !== "edit") throw new HttpError(403, "FORBIDDEN", "Owner access required");
      const content = await suggest(await readJsonBody(req, 300 * 1024), process.env);
      return sendJson(res, 200, { content }, { "Cache-Control": "no-store" });
    }

    if (req.method === "GET") {
      const includeContent = query.meta !== "1";
      const doc = await service.getDoc(id, {
        isPrivileged: permitted(auth, id),
        shareKey: query.s || null,
        version: query.v ?? null,
        includeContent,
        includeFolder: auth.isPrivileged && !query.s && query.check !== "1",
        origin,
      });
      const headers = { "Cache-Control": "no-store" };
      if (auth.isOwner) {
        headers["Set-Cookie"] = issueOwnerSessionCookie(req, process.env);
      }
      if (!includeContent && query.check === "1") {
        return sendJson(res, 200, { latest: doc.latest, createdAt: doc.createdAt }, headers);
      }
      const visible = responseFor(auth, doc);
      if (readOnly) {
        visible.readOnly = true;
        visible.writable = false;
      }
      return sendJson(res, 200, visible, headers);
    }

    if (req.method === "PUT") {
      requireEdit(auth, id);
      const body = await readJsonBody(req);
      if (!auth.isPrivileged && body.folderId !== undefined) {
        throw new HttpError(403, "FORBIDDEN", "Administrator access required for folders");
      }
      const updated = await service.addVersion(id, body, { origin, includeFolder: auth.isPrivileged });
      return sendJson(res, 200, responseFor(auth, updated), { "Cache-Control": "no-store" });
    }

    if (!auth.isPrivileged) throw new HttpError(auth.member ? 403 : 401, "FORBIDDEN", "Administrator required");

    if (req.method === "PATCH") {
      const body = await readJsonBody(req, 16 * 1024);
      const updated = await service.updateDocSettings(id, body, { origin });
      return sendJson(res, 200, responseFor(auth, updated), { "Cache-Control": "no-store" });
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
