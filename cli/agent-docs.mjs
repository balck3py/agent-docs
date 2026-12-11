#!/usr/bin/env node
import fs from "node:fs/promises";

const HELP = `agent-docs CLI (zero dependencies)

Environment:
  AGENT_DOCS_URL    Base URL of your deployment (e.g. https://your-app.vercel.app)
  AGENT_DOCS_TOKEN  AI Bearer token (AI_TOKEN)

Commands:
  push <file|-> --slug <slug> [--title <text>] [--note <text>] [--shared] [--update]
      Create a new document (v1) or append a new version (--update).
      Use '-' as file path to read HTML from stdin.
  pull <slug> [--v <num>] [--raw]
      Fetch document metadata and HTML content (latest or specific version).
  list
      List all documents.
  share <slug> [--revoke | --rotate]
      Enable sharing, revoke share links (--revoke), or rotate share key (--rotate).
  delete <slug>
      Delete a document from active index (private Git history stays intact).

Common flags:
  --url <base-url>    Override AGENT_DOCS_URL
  --token <token>     Override AGENT_DOCS_TOKEN
  -h, --help          Show this help
`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  const boolFlags = new Set(["shared", "update", "raw", "revoke", "rotate", "help", "h"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else if (arg.startsWith("--")) {
      const raw = arg.slice(2);
      const eqIdx = raw.indexOf("=");
      if (eqIdx !== -1) {
        const key = raw.slice(0, eqIdx);
        const val = raw.slice(eqIdx + 1);
        flags[key] = boolFlags.has(key) ? val !== "false" && val !== "0" : val;
      } else if (boolFlags.has(raw)) {
        flags[raw] = true;
      } else {
        const val = argv[i + 1];
        if (val === undefined) throw new Error(`Missing value for --${raw}`);
        flags[raw] = val;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function apiRequest(baseUrl, token, path, { method = "GET", body } = {}) {
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.error?.message || text || `HTTP ${res.status}`;
    const err = new Error(`HTTP ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  if (flags.help || !cmd) {
    process.stdout.write(HELP);
    process.exit(0);
  }

  const baseUrl = flags.url || process.env.AGENT_DOCS_URL;
  const token = flags.token || process.env.AGENT_DOCS_TOKEN;
  if (!baseUrl) throw new Error("AGENT_DOCS_URL (or --url) is required");
  if (!token) throw new Error("AGENT_DOCS_TOKEN (or --token) is required");

  if (cmd === "push") {
    const file = positional[1];
    if (!file) throw new Error("Usage: push <file|-> --slug <slug> [--title ...] [--note ...] [--shared] [--update]");
    const content = file === "-" ? await readStdin() : await fs.readFile(file, "utf8");
    const slug = flags.slug;

    if (flags.update) {
      if (!slug) throw new Error("--slug is required when using --update");
      const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
        method: "PUT",
        body: {
          content,
          ...(flags.title !== undefined ? { title: flags.title } : {}),
          ...(flags.note !== undefined ? { note: flags.note } : {}),
        },
      });
      process.stdout.write(`${JSON.stringify({ id: data.id, version: data.version, url: data.url, shareUrl: data.shareUrl, visibility: data.visibility }, null, 2)}\n`);
      return;
    }

    const data = await apiRequest(baseUrl, token, "/api/docs", {
      method: "POST",
      body: {
        ...(slug ? { slug } : {}),
        ...(flags.title ? { title: flags.title } : {}),
        ...(flags.note ? { note: flags.note } : {}),
        visibility: flags.shared ? "shared" : "private",
        content,
      },
    });
    process.stdout.write(`${JSON.stringify({ id: data.id, version: data.version, url: data.url, shareUrl: data.shareUrl, visibility: data.visibility }, null, 2)}\n`);
    return;
  }

  if (cmd === "pull") {
    const slug = positional[1];
    if (!slug) throw new Error("Usage: pull <slug> [--v <num>] [--raw]");
    const qs = flags.v ? `?v=${encodeURIComponent(flags.v)}` : "";
    const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}${qs}`);
    if (flags.raw) {
      process.stdout.write(data.content);
    } else {
      process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    }
    return;
  }

  if (cmd === "list") {
    const data = await apiRequest(baseUrl, token, "/api/docs");
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  if (cmd === "share") {
    const slug = positional[1];
    if (!slug) throw new Error("Usage: share <slug> [--revoke | --rotate]");
    const payload = flags.revoke
      ? { visibility: "private" }
      : flags.rotate
        ? { rotateShareKey: true }
        : { visibility: "shared" };
    const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: payload,
    });
    process.stdout.write(`${JSON.stringify({ id: data.id, visibility: data.visibility, url: data.url, shareUrl: data.shareUrl }, null, 2)}\n`);
    return;
  }

  if (cmd === "delete") {
    const slug = positional[1];
    if (!slug) throw new Error("Usage: delete <slug>");
    const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
      method: "DELETE",
    });
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }

  throw new Error(`Unknown command '${cmd}'. Run with --help for usage.`);
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
