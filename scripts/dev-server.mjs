import foldersHandler from "../api/folders.mjs";
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import authHandler from "../api/auth.mjs";
import docsHandler from "../api/docs.mjs";
import docByIdHandler from "../api/docs/[id].mjs";
import docVersionHandler from "../api/docs/[id]/v/[num].mjs";
import { SECURITY_HEADERS } from "../lib/http.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");

const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const dashboardPolicy = config.headers.find(h => h.source === "/").headers.find(h => h.key === "Content-Security-Policy").value;
const MIME_TYPES = {
  ".svg": "image/svg+xml",
  ".md": "text/markdown; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

async function serveStatic(res, relPath, cspHeader) {
  const fullPath = path.resolve(PUBLIC_DIR, relPath);
  if (!fullPath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(404, SECURITY_HEADERS);
    res.end("Not found");
    return;
  }
  try {
    const content = await fs.readFile(fullPath);
    const ext = path.extname(fullPath);
    const headers = {
      ...SECURITY_HEADERS,
      "X-Frame-Options": "DENY",
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": String(content.length),
    };
    if (cspHeader) headers["Content-Security-Policy"] = cspHeader;
    res.writeHead(200, headers);
    res.end(content);
  } catch {
    res.writeHead(404, SECURITY_HEADERS);
    res.end("Not found");
  }
}

export function createDevRequestListener() {
  return async (req, res) => {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;
    const query = Object.fromEntries(url.searchParams.entries());

    if (pathname === "/api/auth") {
      req.query = query;
      return authHandler(req, res);
    }
    if (pathname === "/api/folders") return foldersHandler(req, res);
    if (pathname === "/api/docs") {
      req.query = query;
      return docsHandler(req, res);
    }

    const versionMatch = /^\/api\/docs\/([^/]+)\/v\/([^/]+)$/.exec(pathname);
    if (versionMatch) {
      try {
        req.query = { ...query, id: decodeURIComponent(versionMatch[1]), num: decodeURIComponent(versionMatch[2]) };
      } catch {
        res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Malformed URL");
        return;
      }
      return docVersionHandler(req, res);
    }

    const docMatch = /^\/api\/docs\/([^/]+)$/.exec(pathname);
    if (docMatch) {
      try {
        req.query = { ...query, id: decodeURIComponent(docMatch[1]) };
      } catch {
        res.writeHead(400, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
        res.end("Malformed URL");
        return;
      }
      return docByIdHandler(req, res);
    }

    if (pathname === "/favicon.svg") return serveStatic(res, "favicon.svg");
    if (pathname === "/agent-docs/SKILL.md") return serveStatic(res, "agent-docs/SKILL.md", "sandbox");
    if (/^\/templates\/[a-z-]+\.(html|md|svg)$/.test(pathname)) {
      return serveStatic(res, pathname.slice(1), "sandbox");
    }
    const folderRoute = /^\/(?!(?:api|templates|agent-docs)(?:\/|$))[^./]+(?:\/([a-z0-9-]+)\.html)?\/?$/.exec(pathname);
    if (pathname === "/" || pathname === "/index.html" || (folderRoute && !folderRoute[1])) {
      return serveStatic(
        res,
        "index.html",
        dashboardPolicy
      );
    }
    if (folderRoute?.[1] || pathname === "/_viewer.html" || /^\/[a-z0-9-]+\.html$/.test(pathname)) {
      return serveStatic(res, "_viewer.html", "frame-ancestors 'none'; base-uri 'self'");
    }
    if (/^\/_[a-z-]+\.(?:js|css)$/.test(pathname)) {
      return serveStatic(res, pathname.slice(1));
    }

    res.writeHead(404, { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  };
}

export async function startDevServer({ port = Number(process.env.PORT || 3000), host = "127.0.0.1" } = {}) {
  const server = http.createServer(createDevRequestListener());
  await new Promise((resolve) => server.listen(port, host, resolve));
  const address = server.address();
  return {
    server,
    port: address.port,
    url: `http://${host}:${address.port}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!process.env.GITHUB_TOKEN && !process.env.LOCAL_DATA_DIR) {
    process.env.LOCAL_DATA_DIR = path.resolve(__dirname, "..", ".local-data");
  }
  const instance = await startDevServer();
  process.stdout.write(`Agent Docs dev server running at ${instance.url}\n`);
}
