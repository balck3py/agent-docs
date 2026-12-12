import {
  buildClearSessionCookie,
  getAuthContext,
  isSecureRequest,
  issueOwnerSessionCookie,
  verifyOwnerCredentials,
} from "../lib/auth.mjs";
import { HttpError, readJsonBody, sendError, sendJson } from "../lib/http.mjs";

export default async function handler(req, res) {
  try {
    const secure = isSecureRequest(req);

    if (req.method === "GET") {
      const auth = getAuthContext(req, process.env);
      const headers = { "Cache-Control": "no-store" };
      if (auth.isOwner) {
        headers["Set-Cookie"] = issueOwnerSessionCookie(req, process.env);
      }
      return sendJson(res, 200, { authenticated: auth.isOwner }, headers);
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req, 8 * 1024);
      const token = typeof body?.token === "string" ? body.token : "";
      if (!verifyOwnerCredentials(token, process.env)) {
        throw new HttpError(401, "UNAUTHORIZED", "Invalid owner token");
      }
      return sendJson(
        res,
        200,
        { authenticated: true },
        {
          "Cache-Control": "no-store",
          "Set-Cookie": issueOwnerSessionCookie(req, process.env),
        }
      );
    }

    if (req.method === "DELETE") {
      return sendJson(
        res,
        200,
        { authenticated: false },
        {
          "Cache-Control": "no-store",
          "Set-Cookie": buildClearSessionCookie({ secure }),
        }
      );
    }

    throw new HttpError(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed`);
  } catch (err) {
    return sendError(res, err);
  }
}
