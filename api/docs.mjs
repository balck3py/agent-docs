import { checkReadOnly, permitted, requireEdit, responseFor } from "../lib/access.mjs";
import { validateSlug } from "../lib/doc-service.mjs";
import { getAuthContext } from "../lib/auth.mjs";
import { getOrigin, HttpError, readJsonBody, sendError, sendJson } from "../lib/http.mjs";
import { getDocService } from "../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    const auth = getAuthContext(req, process.env);
    if (!auth.isPrivileged && !auth.member) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
    }

    const readOnly = checkReadOnly(req.method, process.env);
    const service = getDocService(process.env);
    const origin = getOrigin(req);

    if (req.method === "GET") {
      const docs = (await service.listDocs({ origin })).filter(d => permitted(auth, d.id));
      return sendJson(res, 200, { docs, readOnly }, { "Cache-Control": "no-store" });
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      if (!auth.isPrivileged && body.folderId !== undefined) {
        throw new HttpError(403, "FORBIDDEN", "Administrator access required for folders");
      }
      if (auth.member) {
        requireEdit(auth, validateSlug(body.slug));
        if (body.visibility && body.visibility !== "private") throw new HttpError(403, "FORBIDDEN", "Private creation only");
      }
      const created = await service.createDoc(body, { origin });
      return sendJson(res, 201, responseFor(auth, created), { "Cache-Control": "no-store" });
    }

    throw new HttpError(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed`);
  } catch (err) {
    return sendError(res, err);
  }
}
