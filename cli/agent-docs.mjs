#!/usr/bin/env node
import fs from "node:fs/promises";
import { authoringWarnings } from "../lib/authoring.mjs";
import { apiRequest, authoringGuide } from "./client.mjs";

const HELP = `agent-docs CLI (zero dependencies)

Environment:
  AGENT_DOCS_URL    Base URL of your deployment (e.g. https://your-app.vercel.app)
  AGENT_DOCS_TOKEN  Scoped access token or administrator AI_TOKEN

Commands:
  guide
      Print the shared Agent Docs authoring skill offline.
  check <file|-> [--format html|md|svg]
      Check common layout and theme issues locally without uploading.
  push <file|-> --slug <slug> [--format html|md|svg] [--title <text>] [--note <text>] [--shared] [--update] [--base <num>] [--folder <id>]
      Create a new document (v1) or append a new version (--update).
      Use '-' as file path to read source from stdin.
  pull <slug> [--v <num>] [--raw]
      Fetch document metadata and source (latest or specific version).
  list
      List all documents.
  folders
      List the folder tree and document assignments (administrator).
  folders create <name> [--parent <id>]
  folders rename <id> <name>
  folders move <id> --parent <id|root>
  folders delete <id>
      Unfile direct documents and promote subfolders. Keep all documents.
  move <slug> [more slugs...] --folder <id|unfiled>
      Organize existing documents without publishing versions.
  restore <slug> --v <num> [--base <num>]
      Append a copy of an earlier snapshot as a new version.
  share <slug> [--v <num> | --all | --revoke | --rotate]
      Pin one version (--v), share full history (--all), rotate the default link or revoke ALL links.
  links <slug> [--create --v <num> | --create --all | --revoke <id> | --rotate <id>]
      Create an independent link with --label <text> and optional --expires <ISO date>.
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
  const boolFlags = new Set(["shared", "update", "raw", "revoke", "rotate", "all", "create", "help", "h"]);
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

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  if (flags.help || !cmd) {
    process.stdout.write(HELP);
    process.exit(0);
  }

  if (cmd === "guide") {
    process.stdout.write(authoringGuide());
    return;
  }
  if (cmd === "check") {
    const file = positional[1];
    if (!file) throw new Error("Usage: check <file|-> [--format html|md|svg]");
    const format = flags.format || file.match(/\.(svg|md)$/i)?.[1].toLowerCase() || "html";
    if (!["html", "md", "svg"].includes(format)) throw new Error("Expected html, md or svg");
    const content = file === "-" ? await readStdin() : await fs.readFile(file, "utf8");
    if (!content.trim()) throw new Error("Empty document");
    console.log(JSON.stringify({ format, warnings: authoringWarnings(content, format) }, null, 2));
    return;
  }

  const baseUrl = flags.url || process.env.AGENT_DOCS_URL;
  const token = flags.token || process.env.AGENT_DOCS_TOKEN;
  if (!baseUrl) throw new Error("AGENT_DOCS_URL (or --url) is required");
  if (!token) throw new Error("AGENT_DOCS_TOKEN (or --token) is required");

  if (cmd === "folders" || cmd === "move") {
    const [, action, id, name] = positional;
    const parentId = flags.parent === "root" ? null : flags.parent;
    let body;
    if (cmd === "move") {
      if (!action || !flags.folder) throw new Error("Usage: move <slug...> --folder <id|unfiled>");
      body = { action: "assign", slugs: positional.slice(1), folderId: flags.folder === "unfiled" ? null : flags.folder };
    } else if (action === "create" && id && positional.length === 3) body = { action, name: id, parentId };
    else if (action === "rename" && id && name && positional.length === 4) body = { action, id, name };
    else if (action === "move" && id && flags.parent && positional.length === 3) body = { action, id, parentId };
    else if (action === "delete" && id && positional.length === 3) body = { action, id };
    else if (action !== undefined) throw new Error("Invalid folder command. Run with --help for usage.");
    const result = await apiRequest(baseUrl, token, "/api/folders", body ? { method: "POST", body } : {});
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (cmd === "push") {
    const file = positional[1];
    if (!file) throw new Error("Usage: push <file|-> --slug <slug> [--format html|md|svg] [--title ...] [--note ...] [--shared] [--update] [--base <num>] [--folder <id>]");
    const content = file === "-" ? await readStdin() : await fs.readFile(file, "utf8");
    const slug = flags.slug;

    if (flags.update) {
      if (!slug) throw new Error("--slug is required when using --update");
      const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
        method: "PUT",
        body: {
          content,
          format: flags.format,
          folderId: flags.folder,
          ...(flags.base !== undefined ? { baseVersion: flags.base } : {}),
          ...(flags.title !== undefined ? { title: flags.title } : {}),
          ...(flags.note !== undefined ? { note: flags.note } : {}),
        },
      });
      process.stdout.write(`${JSON.stringify({ id: data.id, version: data.version, url: data.url, shareUrl: data.shareUrl, visibility: data.visibility, folderId: data.folderId, warnings: data.warnings }, null, 2)}\n`);
      return;
    }

    const data = await apiRequest(baseUrl, token, "/api/docs", {
      method: "POST",
      body: {
        ...(slug ? { slug } : {}),
        ...(flags.title ? { title: flags.title } : {}),
        ...(flags.note ? { note: flags.note } : {}),
        format: flags.format,
        folderId: flags.folder,
        visibility: flags.shared ? "shared" : "private",
        content,
      },
    });
    process.stdout.write(`${JSON.stringify({ id: data.id, version: data.version, url: data.url, shareUrl: data.shareUrl, visibility: data.visibility, folderId: data.folderId, warnings: data.warnings }, null, 2)}\n`);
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

  if (cmd === "restore") {
    const slug = positional[1];
    if (!slug || !flags.v) throw new Error("Usage: restore <slug> --v <num> [--base <num>]");
    const { id, version, url } = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
      method: "PUT",
      body: { restoreVersion: flags.v, baseVersion: flags.base },
    });
    process.stdout.write(JSON.stringify({ id, version, url }, null, 2) + "\n");
    return;
  }

  if (cmd === "share") {
    if (flags.expires !== undefined || flags.label !== undefined) throw new Error("Use links --create for a label or expiry");
    const slug = positional[1];
    if (!slug || [flags.all, flags.v !== undefined, flags.revoke, flags.rotate].filter(Boolean).length > 1) {
      throw new Error("Usage: share <slug> [--v <num> | --all | --revoke | --rotate]");
    }
    const payload = flags.revoke
      ? { visibility: "private" }
      : flags.rotate
        ? { rotateShareKey: true }
        : { visibility: "shared", shareVersion: flags.all ? null : flags.v };
    const data = await apiRequest(baseUrl, token, `/api/docs/${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: payload,
    });
    process.stdout.write(`${JSON.stringify({ id: data.id, visibility: data.visibility, shareVersion: data.shareVersion, url: data.url, shareUrl: data.shareUrl }, null, 2)}\n`);
    return;
  }

  if (cmd === "links") {
    const slug = positional[1];
    if (!slug) throw new Error("Usage: links <slug> [--create | --revoke id | --rotate id]");
    const path = "/api/docs/" + encodeURIComponent(slug);
    const meta = await apiRequest(baseUrl, token, path + "?meta=1");
    if (!meta.links) throw new Error("Administrator access and an updated server are required");
    let link;
    if ([flags.create, flags.revoke, flags.rotate].filter(Boolean).length > 1) throw new Error("Choose one action");
    if (flags.create) {
      if (Boolean(flags.v) === Boolean(flags.all)) throw new Error("Choose --v <num> or --all");
      link = { action: "create", version: flags.all ? null : flags.v, label: flags.label, expiresAt: flags.expires };
    } else if (flags.revoke || flags.rotate) {
      if (!positional[2]) throw new Error("Specify a link ID");
      link = { action: flags.rotate ? "rotate" : "revoke", id: positional[2] };
    }
    const doc = link ? await apiRequest(baseUrl, token, path, { method: "PATCH", body: { link } }) : meta;
    // A creation response can be forwarded without exposing unrelated review URLs.
    const output = flags.create ? [doc.links.at(-1)] : flags.rotate ? doc.links.filter(l => l.id === link.id)
      : flags.revoke ? { revoked: link.id } : doc.links;
    process.stdout.write(JSON.stringify(output, null, 2) + "\n");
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
