import { permitted } from "../../../../lib/access.mjs";
import { validateSlug } from "../../../../lib/doc-service.mjs";
import { getAuthContext } from "../../../../lib/auth.mjs";
import { getQuery, HttpError, sendError, sendText } from "../../../../lib/http.mjs";
import { getDocService } from "../../../../lib/runtime.mjs";

export default async function handler(req, res) {
  try {
    if (req.method !== "GET") {
      throw new HttpError(405, "METHOD_NOT_ALLOWED", `Method ${req.method} not allowed`);
    }

    const query = getQuery(req);
    const auth = getAuthContext(req, process.env);
    const service = getDocService(process.env);

    const snapshot = await service.getVersionContent(query.id, query.num, {
      isPrivileged: permitted(auth, validateSlug(query.id)),
      shareKey: query.s || null,
    });

    // Serve as text/plain + CSP sandbox so direct navigation never executes HTML on the app origin.
    return sendText(res, 200, snapshot.content, "text/plain; charset=utf-8", {
      "Cache-Control": query.s || auth.member ? "private, no-store" : "private, max-age=31536000, immutable",
      "Content-Security-Policy": "sandbox",
    });
  } catch (err) {
    return sendError(res, err);
  }
}
