import { checkReadOnly } from "../lib/access.mjs";
import { getAuthContext } from "../lib/auth.mjs";
import { HttpError, readJsonBody, sendError, sendJson } from "../lib/http.mjs";
import { getDocService } from "../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    const auth = getAuthContext(req, process.env);
    if (!auth.isPrivileged) throw new HttpError(auth.member ? 403 : 401, "FORBIDDEN", "Administrator access required");
    const readOnly = checkReadOnly(req.method, process.env);
    const { folders } = getDocService(process.env);
    const headers = { "Cache-Control": "no-store" };
    if (req.method === "GET") {
      return sendJson(res, 200, { ...await folders.library(), readOnly }, headers);
    }
    if (req.method !== "POST") throw new HttpError(405, "METHOD_NOT_ALLOWED", "Use GET or POST");
    if (auth.isOwner && !/^application\/json\b/i.test(req.headers["content-type"] || "")) {
      throw new HttpError(415, "JSON_REQUIRED", "Use application/json");
    }
    const input = await readJsonBody(req, 128 * 1024);
    return sendJson(res, 200, await folders.change(input), headers);
  } catch (err) {
    return sendError(res, err);
  }
}
