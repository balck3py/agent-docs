import { getAuthContext } from "../lib/auth.mjs";
import { getOrigin, HttpError, readJsonBody, sendError, sendJson } from "../lib/http.mjs";
import { getDocService } from "../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    const auth = getAuthContext(req, process.env);
    if (!auth.isPrivileged) {
      throw new HttpError(401, "UNAUTHORIZED", "Authentication required");
    }

    const service = getDocService(process.env);
    const origin = getOrigin(req);

    if (req.method === "GET") {
      const docs = await service.listDocs({ origin });
      return sendJson(res, 200, { docs }, { "Cache-Control": "no-store" });
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const created = await service.createDoc(body, { origin });
      return sendJson(res, 201, created, { "Cache-Control": "no-store" });
    }

    throw new HttpError(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed`);
  } catch (err) {
    return sendError(res, err);
  }
}
