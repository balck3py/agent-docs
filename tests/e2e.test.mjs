import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { apiRequest, authoringGuide } from "../cli/client.mjs";
import { startDevServer } from "../scripts/dev-server.mjs";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLI_PATH = path.resolve(__dirname, "..", "cli", "agent-docs.mjs");

describe("agent-docs end-to-end", () => {
  let tmpDir;
  let server;
  let savedEnv;

  before(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "agent-docs-e2e-"));
    savedEnv = {
      DOCS_READ_ONLY: process.env.DOCS_READ_ONLY,
      DOC_ACCESS_JSON: process.env.DOC_ACCESS_JSON,
      GITHUB_TOKEN: process.env.GITHUB_TOKEN,
      GITHUB_REPO: process.env.GITHUB_REPO,
      LOCAL_DATA_DIR: process.env.LOCAL_DATA_DIR,
      AI_TOKEN: process.env.AI_TOKEN,
      OWNER_TOKEN: process.env.OWNER_TOKEN,
      SESSION_SECRET: process.env.SESSION_SECRET,
    };
    delete process.env.DOCS_READ_ONLY;
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_REPO;
    delete process.env.DOC_ACCESS_JSON;
    process.env.LOCAL_DATA_DIR = path.join(tmpDir, "data");
    process.env.AI_TOKEN = "e2e-ai-token";
    process.env.OWNER_TOKEN = "e2e-owner-token";
    process.env.SESSION_SECRET = "e2e-session-secret-0123456789";

    server = await startDevServer({ port: 0 });
  });

  after(async () => {
    await server?.close();
    for (const [k, v] of Object.entries(savedEnv || {})) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (tmpDir) await fs.rm(tmpDir, { recursive: true, force: true });
  });

  async function runCli(args) {
    const { stdout } = await execFileAsync(process.execPath, [CLI_PATH, ...args], {
      env: {
        ...process.env,
        AGENT_DOCS_URL: server.url,
        AGENT_DOCS_TOKEN: "e2e-ai-token",
      },
    });
    return stdout;
  }

  it("serves one authoring guide and supports offline CLI checks without credentials", async () => {
    const skill = await fetch(server.url + "/agent-docs/SKILL.md");
    assert.match(skill.headers.get("content-type"), /text\/markdown/);
    assert.equal(await skill.text(), authoringGuide());
    const description = authoringGuide().match(/^description: (.+)$/m)[1];
    assert.match(description, /online document/i);
    assert.match(description, /shared document/i);
    assert.match(description, /any language/i);
    assert.doesNotMatch(authoringGuide(), /\p{Script=Han}/u);
    const offline = async (...args) => (await execFileAsync(process.execPath, [CLI_PATH, ...args], { env: {} })).stdout;
    assert.equal(await offline("guide"), authoringGuide());
    const source = path.join(tmpDir, "layout.html");
    await fs.writeFile(source, '<body style="background: #fff; width: 700px"></body>');
    const { warnings } = JSON.parse(await offline("check", source));
    assert.equal(warnings.length, 3);
    const created = JSON.parse(await runCli(["push", source, "--slug", "layout"]));
    assert.deepEqual(created.warnings, warnings);
    const doc = JSON.parse(await runCli(["pull", "layout"]));
    assert.equal(doc.content, await fs.readFile(source, "utf8"));
    assert.ok(!("warnings" in doc));
    await runCli(["delete", "layout"]);
  });

  it("enforces 401 on unauthenticated writes and bad owner login, and supports logout", async () => {
    assert.equal((await fetch(`${server.url}/api/docs`)).status, 401);
    assert.equal(
      (await fetch(`${server.url}/api/docs`, { method: "POST", body: JSON.stringify({ slug: "x", content: "<p>a</p>" }) }))
        .status,
      401
    );
    assert.equal(
      (await fetch(`${server.url}/api/docs/x`, { method: "PUT", body: JSON.stringify({ content: "<p>a</p>" }) })).status,
      401
    );
    assert.equal(
      (await fetch(`${server.url}/api/docs/x`, { method: "PATCH", body: JSON.stringify({ visibility: "shared" }) }))
        .status,
      401
    );
    assert.equal((await fetch(`${server.url}/api/docs/x`, { method: "DELETE" })).status, 401);

    const badLogin = await fetch(`${server.url}/api/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "wrong-token" }),
    });
    assert.equal(badLogin.status, 401);

    const logoutRes = await fetch(`${server.url}/api/auth`, { method: "DELETE" });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get("set-cookie"), /Max-Age=0/);
  });

  it("supports CLI push v1/v2 (--flag=value), duplicate 409, instant refresh, version history, sandbox viewer, and share revocation", async () => {
    const v1File = path.join(tmpDir, "v1.html");
    const v2File = path.join(tmpDir, "v2.html");
    await fs.writeFile(v1File, "<!doctype html><h1>Login v1</h1>", "utf8");
    await fs.writeFile(v2File, "<!doctype html><h1>Login v2</h1>", "utf8");

    // 1. AI pushes v1 using --flag=value syntax
    const created = JSON.parse(
      await runCli(["push", v1File, "--slug=user-account", "--title=User Account", "--note=Initial draft"])
    );
    assert.equal(created.id, "user-account");
    assert.equal(created.version, 1);
    assert.equal(created.url, `${server.url}/user-account.html`);
    assert.equal(created.visibility, "private");

    // Duplicate POST returns 409
    const dupRes = await fetch(`${server.url}/api/docs`, {
      method: "POST",
      headers: { Authorization: "Bearer e2e-ai-token", "Content-Type": "application/json" },
      body: JSON.stringify({ slug: "user-account", content: "<p>dup</p>" }),
    });
    assert.equal(dupRes.status, 409);

    // 2. Semantic URL serves sandboxed viewer with strict headers and no allow-same-origin
    const viewerRes = await fetch(`${server.url}/user-account.html`);
    assert.equal(viewerRes.status, 200);
    assert.equal(viewerRes.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(viewerRes.headers.get("x-content-type-options"), "nosniff");
    const viewerHtml = await viewerRes.text();
    assert.match(viewerHtml, /sandbox="allow-scripts"/);
    assert.doesNotMatch(viewerHtml, /allow-same-origin/);
    assert.deepEqual([...viewerHtml.matchAll(/<button data-width="(\w+)"/g)].map(m => m[1]),
      ["narrow", "default", "wide", "fill"]);
    assert.match(viewerHtml, /id="stage" data-width="wide"/);
    assert.match(viewerHtml, /data-width="wide" aria-pressed="true"/);
    assert.match(viewerHtml, /id="download-html"/);
    assert.match(viewerHtml, /id="download-pdf"/);
    assert.match(viewerHtml, /id="show-toolbar"[^>]*aria-label="Show toolbar"/);
    assert.match(viewerHtml, /id="hide-toolbar"[^>]*aria-label="Hide toolbar"/);
    assert.doesNotMatch(viewerHtml, /full ?screen/i);
    const viewerScript = await (await fetch(server.url + "/_app.js")).text();
    assert.doesNotMatch(viewerScript, /requestFullscreen|exitFullscreen|fullscreenchange/i);
    assert.doesNotMatch(viewerHtml, /data-mode=|id="(?:edit|editor|devices|source|compare|draft)"/);

    // 3. Unauthenticated requests to private doc metadata and version snapshot both return 404
    assert.equal((await fetch(`${server.url}/api/docs/user-account?meta=1`)).status, 404);
    assert.equal((await fetch(`${server.url}/api/docs/user-account/v/1`)).status, 404);

    // 4. Owner signs in via HttpOnly cookie
    const loginRes = await fetch(`${server.url}/api/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "e2e-owner-token" }),
    });
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Max-Age=34560000/);
    const cookieHeader = setCookie.split(";")[0];

    // 5. AI pushes v2 -> immediate refresh sees latest=2 with no-store
    const updated = JSON.parse(
      await runCli(["push", v2File, "--slug", "user-account", "--update", "--note", "Add OAuth"])
    );
    assert.equal(updated.version, 2);
    assert.match(updated.warnings[0], /viewport/);
    assert.equal(updated.url, `${server.url}/user-account.html`);

    const metaRes = await fetch(`${server.url}/api/docs/user-account?meta=1`, {
      headers: { cookie: cookieHeader },
    });
    assert.equal(metaRes.status, 200);
    assert.equal(metaRes.headers.get("cache-control"), "no-store");
    assert.match(metaRes.headers.get("set-cookie"), /Max-Age=34560000/);
    const meta = await metaRes.json();
    assert.equal(meta.latest, 2);
    assert.equal(meta.versions.length, 2);

    // 6. Snapshot endpoint returns text/plain + CSP sandbox + immutable cache
    const snap1Res = await fetch(`${server.url}/api/docs/user-account/v/1`, {
      headers: { cookie: cookieHeader },
    });
    assert.equal(snap1Res.status, 200);
    assert.equal(snap1Res.headers.get("content-type"), "text/plain; charset=utf-8");
    assert.equal(snap1Res.headers.get("content-security-policy"), "sandbox");
    assert.match(snap1Res.headers.get("cache-control"), /immutable/);
    assert.equal(await snap1Res.text(), "<!doctype html><h1>Login v1</h1>");

    const pulledV1 = await runCli(["pull", "user-account", "--v=1", "--raw"]);
    assert.equal(pulledV1, "<!doctype html><h1>Login v1</h1>");

    // 7. Share -> guest can read with ?s= -> revoke kills link immediately
    const shared = JSON.parse(await runCli(["share", "user-account"]));
    assert.equal(shared.visibility, "shared");
    const shareKey = new URL(shared.shareUrl).searchParams.get("s");
    assert.ok(shareKey);

    const guestRes = await fetch(`${server.url}/api/docs/user-account/v/2?s=${encodeURIComponent(shareKey)}`);
    assert.equal(guestRes.status, 200);
    assert.equal(await guestRes.text(), "<!doctype html><h1>Login v2</h1>");

    await runCli(["share", "user-account", "--revoke"]);
    const revokedRes = await fetch(`${server.url}/api/docs/user-account/v/2?s=${encodeURIComponent(shareKey)}`);
    assert.equal(revokedRes.status, 404);

    // 8. List & delete via CLI
    const listBefore = JSON.parse(await runCli(["list"]));
    assert.equal(listBefore.docs.length, 1);

    const deleted = JSON.parse(await runCli(["delete", "user-account"]));
    assert.equal(deleted.deleted, true);

    const listAfter = JSON.parse(await runCli(["list"]));
    assert.equal(listAfter.docs.length, 0);
  });

  it("renames library entries without changing the URL, snapshot or a pinned title", async () => {
    const request = (path, method = "GET", body) => apiRequest(server.url, "e2e-ai-token", "/api/docs" + path, { method, body });
    const base = await request("", "POST", { slug: "library", title: "First", format: "md", content: "# Draft" });
    const shared = await request("/library", "PATCH", { link: { action: "create", version: 1 } });
    const link = shared.links[0].url;
    const renamed = await request("/library", "PATCH", { title: "New title" });
    assert.equal(renamed.url, base.url);
    assert.equal(renamed.latest, 1);
    assert.equal(renamed.links[0].url, link);
    const { docs } = await request("");
    const item = docs.find(d => d.id === "library");
    assert.equal(item.title, "New title");
    assert.equal(item.format, "md");
    assert.equal(item.linkCount, 1);
    assert.equal(item.visibility, "shared");
    assert.ok(!("links" in item || "content" in item));
    const guest = await (await fetch(server.url + "/api/docs/library" + new URL(link).search)).json();
    assert.equal(guest.title, "First");
    assert.equal(guest.content, "# Draft");
    await request("/library", "DELETE");
  });

  it("pins guest JSON and raw reads, restores as a new revision, and revokes via CLI", async () => {
    const path = server.url + "/api/docs/review";
    const headers = { Authorization: "Bearer e2e-ai-token", "Content-Type": "application/json" };
    const write = (url, method, payload) => fetch(url, { method, headers, body: JSON.stringify(payload) });
    assert.ok((await write(server.url + "/api/docs", "POST", { slug: "review", content: "draft" })).ok);
    assert.ok((await write(path, "PUT", { content: "final", baseVersion: 1 })).ok);
    const full = JSON.parse(await runCli(["share", "review"]));
    const pin = JSON.parse(await runCli(["share", "review", "--v", "2"]));
    assert.equal(pin.shareVersion, 2);
    assert.equal((await fetch(path + new URL(full.shareUrl).search)).status, 404);
    const key = new URL(pin.shareUrl).searchParams.get("s");
    const guest = (suffix = "") => fetch(path + suffix.replace("?", "?s=" + key + "&"));
    const restore = JSON.parse(await runCli(["restore", "review", "--v", "1", "--base", "2"]));
    assert.equal(restore.version, 3);
    const doc = await (await fetch(path, { headers })).json();
    assert.equal(doc.content, "draft");
    assert.equal(doc.versions[2].restoredFrom, 1);
    assert.equal(doc.versions[2].note, "Restored from v1");
    assert.equal((await write(path, "PUT", { restoreVersion: 2, baseVersion: 2 })).status, 409);
    const visible = await (await guest("?")).json();
    assert.equal(visible.content, "final");
    const check = "?meta=1&check=1";
    assert.equal((await fetch(path + check)).status, 404);
    assert.deepEqual(await (await guest(check)).json(), { latest: 2, createdAt: doc.createdAt });
    assert.deepEqual(await (await fetch(path + check, { headers })).json(), { latest: 3, createdAt: doc.createdAt });
    assert.deepEqual(visible.versions.map(item => item.v), [2]);
    const snapshot = await guest("/v/2?");
    assert.equal(await snapshot.text(), "final");
    assert.match(snapshot.headers.get("cache-control"), /no-store/);
    for (const v of [1, 3]) {
      for (const suffix of ["?v=" + v, "?meta=1&v=" + v, "/v/" + v + "?"]) {
        assert.equal((await guest(suffix)).status, 404);
      }
    }
    await runCli(["share", "review", "--revoke"]);
    assert.equal((await guest("/v/2?")).status, 404);
    await runCli(["delete", "review"]);
  });

  it("refuses to send a pinned share to a legacy server", async (t) => {
    const methods = [];
    t.mock.method(globalThis, "fetch", async (_url, options) => {
      methods.push(options.method);
      return Response.json({ visibility: "private", latest: 1 });
    });
    await assert.rejects(apiRequest(server.url, "test", "/api/docs/example", {
      method: "PATCH", body: { visibility: "shared", shareVersion: 1 },
    }), /Upgrade/);
    assert.deepEqual(methods, ["GET"]);
  });

  it("serves document and folder MCP tools over stdio without leaking credentials to ordinary reads", async () => {
    const child = spawn(process.execPath, [path.resolve(__dirname, "../cli/mcp.mjs")], {
      env: { ...process.env, AGENT_DOCS_URL: server.url, AGENT_DOCS_TOKEN: "e2e-ai-token" },
    });
    const output = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let id = 0;
    async function rpc(method, params) {
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) + "\n");
      const { value } = await output.next();
      assert.ok(value);
      assert.doesNotMatch(value, /e2e-ai-token/);
      const response = JSON.parse(value);
      assert.equal(response.id, id);
      return response;
    }
    async function call(name, args) {
      const { result } = await rpc("tools/call", { name, arguments: args });
      assert.ok(!result.isError, result.content[0].text);
      return JSON.parse(result.content[0].text);
    }
    const slug = "mcp-test";
    try {
      const init = await rpc("initialize", { protocolVersion: "2025-06-18" });
      assert.equal(init.result.instructions, authoringGuide());
      assert.equal(init.result.protocolVersion, "2025-06-18");
      child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
      const { tools } = (await rpc("tools/list")).result;
      assert.equal(tools.length, 10);
      assert.doesNotMatch(JSON.stringify(tools), /\p{Script=Han}/u);
      for (const name of ["create_document", "update_document"]) {
        assert.match(tools.find(t => t.name === name).inputSchema.properties.content.description, /Fill.*transparent/);
      }
      const folder = await call("manage_folder", { action: "create", name: "MCP" });
      const created = await call("create_document", { slug, content: "first", folderId: folder.id });
      assert.equal(created.folderId, folder.id);
      assert.equal((await call("list_folders", {})).docs.find(d => d.id === slug).folderId, folder.id);
      await call("move_documents", { slugs: [slug], unfile: true });
      assert.equal((await call("list_folders", {})).docs.find(d => d.id === slug).folderId, null);
      await call("manage_folder", { action: "delete", id: folder.id });
      assert.equal(created.url, `${server.url}/mcp/${slug}.html`);
      assert.equal(created.visibility, "private");
      assert.match(created.warnings[0], /viewport/);
      assert.ok((await call("list_documents", {})).some(doc => doc.id === slug));
      process.env.DOCS_READ_ONLY = "1";
      try {
        const listed = await rpc("tools/call", { name: "list_documents", arguments: {} });
        assert.match(listed.result.content[1].text, /read-only/);
      } finally { delete process.env.DOCS_READ_ONLY; }
      const pin = await call("share_document", { slug, action: "pin", version: 1 });
      assert.ok(pin.shareUrl);
      const review = await call("share_document", { slug, action: "create", version: 1, label: "Client" });
      assert.equal(review.label, "Client");
      assert.ok(review.url);
      await call("share_document", { slug, action: "revoke", linkId: review.id });
      const guest = server.url + "/api/docs/" + slug + new URL(review.url).search;
      assert.equal((await fetch(guest)).status, 404);
      const updated = await call("update_document", { slug, content: "second", baseVersion: 1 });
      assert.equal(updated.version, 2);
      assert.equal(updated.url, `${server.url}/${slug}.html`);
      const read = await call("get_document", { slug });
      assert.equal(read.content, "second");
      assert.ok(!("shareUrl" in read || "shareKey" in read));
      assert.equal((await call("list_versions", { slug })).length, 2);
      const conflict = await rpc("tools/call", { name: "update_document", arguments: { slug, baseVersion: 1, content: "stale" } });
      assert.equal(conflict.result.isError, true);
      const restored = await call("restore_version", { slug, version: 1, baseVersion: 2 });
      assert.equal(restored.version, 3);
      assert.equal(restored.url, updated.url);
      const bad = await rpc("tools/call", { name: "get_document", arguments: { slug: "../bad" } });
      assert.equal(bad.error.code, -32602);
      assert.equal((await call("share_document", { slug, action: "revoke" })).shareUrl, null);
    } finally {
      child.stdin.end();
      await runCli(["delete", slug]);
    }
  });

  it("organizes folders via CLI and enforces read-only and guest access on the API", async () => {
    const cli = async (...args) => JSON.parse(await runCli(args));
    const url = server.url + "/api/folders";
    assert.equal((await fetch(url)).status, 401);
    const root = await cli("folders", "create", "Design");
    const child = await cli("folders", "create", "Drafts", "--parent", root.id);
    assert.equal(child.parentId, root.id);
    const file = path.join(tmpDir, "folder.html");
    await fs.writeFile(file, "<p>Example</p>");
    const doc = await cli("push", file, "--slug", "example", "--folder", child.id, "--shared");
    assert.equal(doc.folderId, child.id);
    assert.equal(doc.url, server.url + "/drafts/example.html");
    assert.equal(new URL(doc.shareUrl).pathname, "/example.html");
    const details = await cli("pull", "example");
    assert.deepEqual(details.folderPath, [{ name: "Design", slug: "design" }, { name: "Drafts", slug: "drafts" }]);
    const query = new URL(doc.shareUrl).search;
    assert.equal((await fetch(url + query)).status, 401);
    const guest = await (await fetch(server.url + "/api/docs/example" + query)).json();
    assert.ok(!("folderId" in guest || "stateId" in guest));
    assert.ok(!("folderPath" in guest));
    assert.equal(guest.url, server.url + "/example.html");
    await cli("folders", "rename", child.id, "Final");
    assert.equal((await cli("push", file, "--slug", "example", "--update")).url, server.url + "/final/example.html");
    await cli("folders", "move", child.id, "--parent", "root");
    await cli("move", "example", "--folder", root.id);
    const library = await cli("folders");
    assert.equal(library.docs.find(d => d.id === "example").folderId, root.id);
    assert.equal(library.folders.find(f => f.name === "Final").parentId, null);
    process.env.DOCS_READ_ONLY = "1";
    try {
      assert.ok((await cli("folders")).readOnly);
      await assert.rejects(cli("folders", "delete", root.id), /403/);
    } finally { delete process.env.DOCS_READ_ONLY; }
    await cli("folders", "delete", root.id);
    await cli("folders", "delete", child.id);
    await cli("delete", "example");
  });

  it("serves a local Library shortcut before the folder trail on nested documents", async () => {
    const viewer = await (await fetch(server.url + "/backend/design.html")).text();
    const beforeTrail = viewer.split('id="reader-path"')[0];
    const shortcut = beforeTrail.match(/<a [^>]*id="dashboard"[^>]*>[^]*?<\/a>/)?.[0];
    assert.ok(shortcut);
    assert.match(shortcut, /href="\/"/);
    assert.match(shortcut, /aria-label="[^"]+"/);
    assert.match(shortcut, /<img [^>]*src="\/favicon\.svg"/);
    const icon = await fetch(server.url + "/favicon.svg");
    assert.equal(icon.status, 200);
    assert.match(icon.headers.get("content-type"), /image\/svg\+xml/);
    assert.match(await icon.text(), /<svg /);
  });

  it("serves private Unicode folder paths without shadowing templates or API routes", async () => {
    const folder = encodeURIComponent("工程-설계");
    const library = await fetch(server.url + "/" + folder);
    assert.match(library.headers.get("content-security-policy"), /default-src 'self'/);
    assert.match(await library.text(), /id="folder-path"/);
    const viewer = await fetch(server.url + "/" + folder + "/sample-doc.html?v=1");
    assert.match(viewer.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.match(await viewer.text(), /id="reader-path"/);
    const template = await fetch(server.url + "/templates/blank.html");
    assert.doesNotMatch(await template.text(), /id="reader-path"/);
    assert.equal((await fetch(server.url + "/api/not-a-document.html")).status, 404);
  });

  it("round trips Markdown and manages individual review links through the CLI", async () => {
    const file = path.join(tmpDir, "plan.md");
    await fs.writeFile(file, "# Plan");
    await runCli(["push", file, "--slug", "plan", "--format", "md"]);
    const doc = JSON.parse(await runCli(["pull", "plan"]));
    assert.equal(doc.format, "md");
    assert.equal(doc.content, "# Plan");
    const links = async (...args) => JSON.parse(await runCli(["links", "plan", ...args]));
    const [link] = await links("--create", "--v", "1", "--label", "Team", "--expires", "2099-01-01T00:00:00Z");
    assert.equal(link.label, "Team");
    assert.equal(link.version, 1);
    assert.deepEqual(await links(), [link]);
    assert.notEqual((await links("--rotate", link.id))[0].url, link.url);
    assert.deepEqual(await links("--revoke", link.id), { revoked: link.id });
    assert.deepEqual(await links(), []);
    await runCli(["delete", "plan"]);
  });

  it("permits reading published versions but blocks every document mutation on read-only deployments", async () => {
    const base = server.url + "/api/docs";
    const path = base + "/live-preview";
    const admin = { Authorization: "Bearer e2e-ai-token" };
    const content = "<h1>Live snapshot</h1>";
    const created = await (await fetch(base, {
      method: "POST", headers: admin,
      body: JSON.stringify({ slug: "live-preview", visibility: "shared", content }),
    })).json();
    process.env.DOCS_READ_ONLY = "1";
    try {
      const login = await fetch(server.url + "/api/auth", {
        method: "POST", body: JSON.stringify({ token: "e2e-owner-token" }),
      });
      const cookie = login.headers.get("set-cookie").split(";")[0];
      for (const headers of [admin, { cookie }]) {
        assert.equal((await (await fetch(base, { headers })).json()).readOnly, true);
        const doc = await (await fetch(path, { headers })).json();
        assert.equal(doc.readOnly, true);
        assert.equal(doc.writable, false);
        assert.equal(doc.content, content);
        assert.equal((await (await fetch(path + "/v/1", { headers })).text()), content);
        for (const [url, method, body] of [
          [base, "POST", { slug: "other-preview", content }],
          [path, "PUT", { content: "changed" }],
          [path, "PUT", { restoreVersion: 1 }],
          [path, "PATCH", { visibility: "private" }],
          [path + "?state=1", "PUT", { revision: 0, data: 1 }],
          [path, "DELETE"],
        ]) {
          const res = await fetch(url, { method, headers, body: JSON.stringify(body) });
          assert.equal(res.status, 403);
          assert.equal((await res.json()).error.code, "READ_ONLY");
        }
      }
      const guest = await (await fetch(path + "?s=" + created.shareKey)).json();
      assert.equal(guest.latest, 1);
      assert.equal(guest.content, content);
      assert.ok(!guest.links);
    } finally {
      delete process.env.DOCS_READ_ONLY;
      await runCli(["delete", "live-preview"]);
    }
  });

  it("filters scoped credentials across browser sessions, raw reads, editing, sharing and app data", async () => {
    const grant = (role, documents) => ({
      role, documents, sha256: createHash("sha256").update(role).digest("hex"),
    });
    process.env.DOC_ACCESS_JSON = JSON.stringify([
      grant("editor", ["team-*"]), grant("reader", ["team-review"]),
    ]);
    const request = (token, path, method = "GET", body) => fetch(server.url + "/api/docs" + path, {
      method, body: JSON.stringify(body),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "X-Agent-Docs": "edit" },
    });
    const admin = "e2e-ai-token";
    for (const token of ["editor", "reader"]) {
      for (const method of ["GET", "POST"]) {
        assert.equal((await fetch(server.url + "/api/folders", { method, headers: { Authorization: "Bearer " + token } })).status, 403);
      }
    }
    assert.equal((await request("editor", "", "POST", { slug: "team-x", folderId: null, content: "x" })).status, 403);
    assert.equal((await request("editor", "/team-review", "PUT", { folderId: null, content: "x" })).status, 403);
    const create = (token, slug, visibility) => request(token, "", "POST", { slug, visibility, content: "v1" });
    const path = "/team-review";
    const result = await (await create(admin, "team-review", "shared")).json();
    const secretFolder = await apiRequest(server.url, admin, "/api/folders", {
      method: "POST", body: { action: "create", name: "Sensitive work" },
    });
    await apiRequest(server.url, admin, "/api/folders", {
      method: "POST", body: { action: "assign", slugs: ["team-review"], folderId: secretFolder.id },
    });
    await create(admin, "teamother");
    assert.equal((await create("editor", "team-plan")).status, 201);
    assert.equal((await create("editor", "outside")).status, 403);
    assert.equal((await create("editor", "team-public", "shared")).status, 403);
    assert.equal((await create("reader", "team-extra")).status, 403);
    assert.deepEqual((await (await request("reader", "")).json()).docs.map(d => d.id), ["team-review"]);
    assert.equal((await request("editor", "/teamother/v/1")).status, 404);
    assert.equal((await request("reader", path + "/v/1")).headers.get("cache-control"), "private, no-store");
    assert.equal((await request("reader", path, "PUT", { content: "v2" })).status, 403);
    const edit = await request("editor", path, "PUT", { baseVersion: 1, content: "v2" });
    assert.equal(edit.status, 200);
    for (const doc of [await edit.json(), await (await request("reader", path)).json()]) {
      assert.equal(doc.isOwner, false);
      assert.ok(!("folderPath" in doc || "folderId" in doc));
      assert.equal(doc.url, server.url + "/team-review.html");
      assert.equal(doc.latest, 2);
      assert.ok(!("links" in doc || "shareUrl" in doc || "shareKey" in doc));
    }
    assert.equal((await request("editor", path, "PATCH", { visibility: "private" })).status, 403);
    assert.equal((await request("editor", path, "DELETE")).status, 403);
    assert.equal((await request("editor", path + "?suggest=1", "POST", {})).status, 403);
    assert.equal((await request("editor", path + "?state=1", "PUT", { data: [true], revision: 0 })).status, 200);
    assert.equal((await request("reader", path + "?state=1")).status, 403);
    assert.equal((await request("editor", "/teamother?state=1")).status, 403);
    assert.equal((await fetch(server.url + "/api/docs" + path + "?state=1&s=" + result.shareKey)).status, 401);

    const login = await fetch(server.url + "/api/auth", { method: "POST", body: JSON.stringify({ token: "editor" }) });
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const session = async () => (await fetch(server.url + "/api/auth", { headers: { cookie } })).json();
    assert.equal((await session()).role, "editor");
    delete process.env.DOC_ACCESS_JSON;
    assert.equal((await session()).authenticated, false);
  });
});
