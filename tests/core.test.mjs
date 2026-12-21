import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, it } from "node:test";
import {
  getAuthContext,
  resolveSessionSecret,
  safeEqual,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyOwnerCredentials,
  verifySessionToken,
} from "../lib/auth.mjs";
import { createDocService, validateSlug } from "../lib/doc-service.mjs";
import { createGitHubStore } from "../lib/github-store.mjs";
import { getOrigin, getQuery, HttpError, MAX_CONTENT_BYTES, readJsonBody } from "../lib/http.mjs";
import { resolveGitHubRepo } from "../lib/runtime.mjs";

function createMemoryStore({ failFirstIndexConflict = false, failNextMetaPut = false } = {}) {
  const files = new Map();
  const writes = [];
  let indexConflictPending = failFirstIndexConflict;
  let metaFailPending = failNextMetaPut;

  const hash = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

  return {
    writes,
    failNextMetaOnce() {
      metaFailPending = true;
    },
    async getFile(p) {
      const entry = files.get(p);
      return entry ? { content: entry.content, sha: entry.sha } : null;
    },
    async getRawFile(p) {
      const entry = files.get(p);
      return entry ? entry.content : null;
    },
    async putFile(p, content, { sha } = {}) {
      if (p === "docs/_index.json" && indexConflictPending) {
        indexConflictPending = false;
        throw new HttpError(409, "STORAGE_CONFLICT", "Simulated index conflict");
      }
      if (p.endsWith("/meta.json") && metaFailPending) {
        metaFailPending = false;
        throw new HttpError(502, "STORAGE_WRITE_FAILED", "Simulated transient meta failure");
      }
      const existing = files.get(p);
      if (sha) {
        if (!existing || existing.sha !== sha) {
          throw new HttpError(409, "STORAGE_CONFLICT", "SHA mismatch");
        }
      } else if (existing) {
        // Mirror GitHub Contents API rejecting create without sha when target already exists.
        throw new HttpError(409, "STORAGE_CONFLICT", `File already exists: ${p}`);
      }
      const nextSha = hash(content);
      files.set(p, { content, sha: nextSha });
      writes.push(p);
      return { sha: nextSha };
    },
    async deleteFile(p, { sha } = {}) {
      const existing = files.get(p);
      if (!existing) return false;
      if (sha && existing.sha !== sha) {
        throw new HttpError(409, "STORAGE_CONFLICT", "SHA mismatch");
      }
      files.delete(p);
      return true;
    },
  };
}

describe("auth", () => {
  const secret = "test-session-secret-0123456789abcdef";

  it("validates tokens in constant time and rejects empty/mismatched values", () => {
    assert.equal(safeEqual("abc", "abc"), true);
    assert.equal(safeEqual("abc", "abd"), false);
    assert.equal(safeEqual("abc", "abcd"), false);
    assert.equal(safeEqual("", ""), false);
  });

  it("signs, verifies, and rejects tampered or expired session tokens", () => {
    const t0 = 1_700_000_000_000;
    const token = signSessionToken(secret, { ttlSeconds: 60, nowMs: t0 });
    assert.equal(verifySessionToken(token, secret, { nowMs: t0 + 30_000 }), true);
    assert.equal(verifySessionToken(token, secret, { nowMs: t0 + 61_000 }), false);
    assert.equal(verifySessionToken(`${token}x`, secret, { nowMs: t0 + 1_000 }), false);
    assert.equal(verifySessionToken(token, "wrong-secret", { nowMs: t0 + 1_000 }), false);
  });

  it("distinguishes AI Bearer token and owner cookie auth contexts", () => {
    const env = { AI_TOKEN: "ai-key", SESSION_SECRET: secret };
    const session = signSessionToken(secret);

    assert.deepEqual(
      getAuthContext({ headers: { authorization: "Bearer ai-key" } }, env),
      { isAi: true, isOwner: false, isPrivileged: true }
    );
    assert.deepEqual(
      getAuthContext({ headers: { cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(session)}` } }, env),
      { isAi: false, isOwner: true, isPrivileged: true }
    );
    assert.deepEqual(
      getAuthContext({ headers: {} }, env),
      { isAi: false, isOwner: false, isPrivileged: false }
    );
  });

  it("auto-derives session secret when SESSION_SECRET is omitted and auto-detects Vercel repo", () => {
    const envWithoutSecret = { OWNER_TOKEN: "MyDocs2026!", GITHUB_TOKEN: "pat-1" };
    const derived = resolveSessionSecret(envWithoutSecret);
    assert.ok(derived && derived.length === 64);
    assert.equal(verifyOwnerCredentials("MyDocs2026!", envWithoutSecret), true);
    assert.equal(verifyOwnerCredentials("wrong", envWithoutSecret), false);

    // Changing OWNER_TOKEN changes the derived secret (auto-invalidating old cookies)
    assert.notEqual(
      resolveSessionSecret({ OWNER_TOKEN: "NewPass!", GITHUB_TOKEN: "pat-1" }),
      derived
    );
    // Explicit SESSION_SECRET still takes precedence
    assert.equal(
      resolveSessionSecret({ OWNER_TOKEN: "MyDocs2026!", SESSION_SECRET: "custom-secret" }),
      "custom-secret"
    );

    // Auto-detect GITHUB_REPO from Vercel system env vars when GITHUB_REPO is unset
    assert.equal(
      resolveGitHubRepo({ VERCEL_GIT_REPO_OWNER: "balck3py", VERCEL_GIT_REPO_SLUG: "agent-docs" }),
      "balck3py/agent-docs"
    );
    assert.equal(
      resolveGitHubRepo({
        GITHUB_REPO: "balck3py/private-docs",
        VERCEL_GIT_REPO_OWNER: "balck3py",
        VERCEL_GIT_REPO_SLUG: "agent-docs",
      }),
      "balck3py/private-docs"
    );
  });
});

describe("http helpers", () => {
  it("handles Vercel throwing req.body getter, rejects non-object JSON, and enforces size limit", async () => {
    const throwingReq = {};
    Object.defineProperty(throwingReq, "body", {
      get() {
        throw new SyntaxError("Invalid JSON");
      },
    });
    await assert.rejects(() => readJsonBody(throwingReq), { status: 400, code: "INVALID_JSON" });
    await assert.rejects(() => readJsonBody({ body: ["not-an-object"] }), { status: 400, code: "INVALID_JSON" });
    await assert.rejects(() => readJsonBody({ body: "123" }), { status: 400, code: "INVALID_JSON" });
    await assert.rejects(() => readJsonBody({ body: { a: "x".repeat(200) } }, 100), {
      status: 413,
      code: "PAYLOAD_TOO_LARGE",
    });
    assert.deepEqual(await readJsonBody({ body: { ok: true } }), { ok: true });
  });

  it("normalizes repeated query params and forwarded origin headers", () => {
    assert.deepEqual(getQuery({ query: { meta: ["1", "0"], id: "user-account" } }), {
      meta: "1",
      id: "user-account",
    });
    assert.equal(
      getOrigin({
        headers: {
          "x-forwarded-proto": "https, http",
          "x-forwarded-host": "docs.acme.com, internal.proxy",
        },
      }),
      "https://docs.acme.com"
    );
    assert.equal(
      getOrigin({ headers: { "x-forwarded-proto": "javascript", host: "localhost:3000" } }),
      "http://localhost:3000"
    );
  });
});

describe("doc-service", () => {
  it("enforces semantic kebab-case slugs (1-10 words, reserved names, Chinese fallback)", async () => {
    assert.equal(validateSlug("user-account"), "user-account");
    assert.equal(validateSlug("a-b-c-d-e-f-g-h-i-j"), "a-b-c-d-e-f-g-h-i-j");
    assert.throws(() => validateSlug("a-b-c-d-e-f-g-h-i-j-k"), { status: 400 });
    assert.throws(() => validateSlug("index"), { status: 400 });
    assert.throws(() => validateSlug("_viewer"), { status: 400 });
    assert.throws(() => validateSlug("../secret"), { status: 400 });

    const service = createDocService(createMemoryStore());
    await assert.rejects(
      () => service.createDoc({ title: "用户登录方案", content: "<h1>Hi</h1>" }),
      { status: 400, code: "SLUG_REQUIRED" }
    );

    const derived = await service.createDoc({
      title: "User Login Flow & OAuth Design!",
      content: "<h1>Derived</h1>",
    });
    assert.equal(derived.id, "user-login-flow-oauth-design");
    assert.equal(derived.url, "/user-login-flow-oauth-design.html");
  });

  it("writes immutable snapshots before meta.json, recovers from partial failure, and retries index 409", async () => {
    const store = createMemoryStore({ failFirstIndexConflict: true });
    const service = createDocService(store, { now: () => "2026-12-11T12:00:00.000Z" });

    const v1 = await service.createDoc({
      slug: "user-account",
      title: "User Account",
      content: "<h1>v1</h1>",
      note: "   ",
    });
    assert.equal(v1.version, 1);
    assert.equal(v1.versions[0].note, "Initial version");
    assert.deepEqual(store.writes.slice(0, 2), [
      "docs/user-account/v1.html",
      "docs/user-account/meta.json",
    ]);

    await assert.rejects(
      () => service.createDoc({ slug: "user-account", content: "<h1>dup</h1>" }),
      { status: 409, code: "DOC_EXISTS" }
    );

    // Simulate partial failure: v2.html written, then meta.json fails -> retry must recover cleanly
    store.failNextMetaOnce();
    await assert.rejects(
      () => service.addVersion("user-account", { content: "<h1>v2-failed</h1>" }),
      { status: 502 }
    );

    const v2 = await service.addVersion("user-account", {
      content: "<h1>v2-recovered</h1>",
      note: "Add SSO flow",
    });
    assert.equal(v2.version, 2);
    assert.equal(v2.latest, 2);
    const snap2 = await service.getVersionContent("user-account", 2, { isPrivileged: true });
    assert.equal(snap2.content, "<h1>v2-recovered</h1>");
  });

  it("never overwrites the winning snapshot when agents publish from the same base", async () => {
    const service = createDocService(createMemoryStore());
    await service.createDoc({ slug: "parallel", content: "v1" });
    const results = await Promise.allSettled(["first", "second"].map(content =>
      service.addVersion("parallel", { content, note: content, baseVersion: 1 })));
    assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
    assert.equal(results.find(r => r.status === "rejected").reason.status, 409);
    const latest = await service.getDoc("parallel", { isPrivileged: true, includeContent: true });
    assert.equal(latest.content, latest.versions.at(-1).note);
    await assert.rejects(service.addVersion("parallel", { content: "stale", baseVersion: 1 }),
      { status: 409, code: "STALE_VERSION" });
  });

  it("preserves pins through rotation and never enlarges an existing link", async () => {
    const service = createDocService(createMemoryStore());
    const created = await service.createDoc({ slug: "brief", content: "first", title: "Original", visibility: "shared", shareVersion: 1 });
    await service.addVersion("brief", { content: "second", title: "Future title" });
    const pin = await service.updateDocSettings("brief", { rotateShareKey: true });
    assert.equal(pin.shareVersion, 1);
    await assert.rejects(service.getDoc("brief", { shareKey: created.shareKey }), { status: 404 });
    const visible = await service.getDoc("brief", { shareKey: pin.shareKey, includeContent: true });
    assert.equal(visible.content, "first");
    assert.equal(visible.title, "Original");
    assert.equal(visible.latest, 1);
    assert.equal(visible.versions.length, 1);
    await assert.rejects(service.updateDocSettings("brief", { shareVersion: 3 }), { status: 404 });
    await assert.rejects(service.addVersion("brief", { restoreVersion: 1, content: "mixed" }), { status: 400 });
    const all = await service.updateDocSettings("brief", { shareVersion: null });
    assert.notEqual(all.shareKey, pin.shareKey);
    await assert.rejects(service.getDoc("brief", { shareKey: pin.shareKey }), { status: 404 });
    assert.equal((await service.getDoc("brief", { shareKey: all.shareKey })).versions.length, 2);
  });

  it("enforces privacy, shareKey rotation/revocation, blank title fallback, 2 MB limit, and clean delete", async () => {
    const service = createDocService(createMemoryStore());
    await service.createDoc({ slug: "internal-plan", title: "Plan", content: "<p>Secret</p>" });

    // Unauthorized access returns 404 (same as non-existent doc)
    await assert.rejects(() => service.getDoc("internal-plan", { isPrivileged: false }), { status: 404 });
    await assert.rejects(() => service.getDoc("does-not-exist", { isPrivileged: false }), { status: 404 });

    // Contradictory PATCH is rejected; blank title keeps existing title
    await assert.rejects(
      () => service.updateDocSettings("internal-plan", { visibility: "private", rotateShareKey: true }),
      { status: 400, code: "INVALID_REQUEST" }
    );
    const untouchedTitle = await service.updateDocSettings("internal-plan", { title: "   " });
    assert.equal(untouchedTitle.title, "Plan");

    // Share -> valid key works and strips shareKey from public meta
    const shared = await service.updateDocSettings("internal-plan", { visibility: "shared" }, { origin: "https://docs.example.com" });
    assert.ok(shared.shareKey);
    assert.equal(shared.shareUrl, `https://docs.example.com/internal-plan.html?s=${shared.shareKey}`);

    await assert.rejects(
      () => service.getDoc("internal-plan", { isPrivileged: false, shareKey: "wrong" }),
      { status: 404 }
    );
    const guestMeta = await service.getDoc("internal-plan", { isPrivileged: false, shareKey: shared.shareKey });
    assert.equal(guestMeta.isOwner, false);
    assert.equal("shareKey" in guestMeta, false);

    // Rotate invalidates old share key
    const rotated = await service.updateDocSettings("internal-plan", { rotateShareKey: true });
    assert.notEqual(rotated.shareKey, shared.shareKey);
    await assert.rejects(
      () => service.getDoc("internal-plan", { isPrivileged: false, shareKey: shared.shareKey }),
      { status: 404 }
    );

    // Revoke invalidates rotated key
    await service.updateDocSettings("internal-plan", { visibility: "private" });
    await assert.rejects(
      () => service.getDoc("internal-plan", { isPrivileged: false, shareKey: rotated.shareKey }),
      { status: 404 }
    );

    await assert.rejects(service.updateDocSettings("internal-plan", { rotateShareKey: true }),
      { status: 409, code: "NOT_SHARED" });

    // Enforce 2 MB payload limit
    await assert.rejects(
      () => service.addVersion("internal-plan", { content: "x".repeat(MAX_CONTENT_BYTES + 1) }),
      { status: 413, code: "PAYLOAD_TOO_LARGE" }
    );

    // Delete removes from index and allows clean re-creation
    await service.deleteDoc("internal-plan");
    assert.deepEqual(await service.listDocs(), []);
    const recreated = await service.createDoc({ slug: "internal-plan", content: "<p>Fresh</p>" });
    assert.equal(recreated.version, 1);
  });
});

describe("github-store", () => {
  it("handles >1MB raw fallback, >1MB delete race, 422-as-409 conflict, deleteFile, and redacts 502 details", async () => {
    let rawFetched = false;

    const fakeFetch = async (url, opts) => {
      const accept = opts?.headers?.Accept || "";
      if (opts.method === "GET" && url.includes("large.html")) {
        if (accept.includes("raw")) {
          rawFetched = true;
          return new Response("<html>large-body</html>", { status: 200 });
        }
        return new Response(JSON.stringify({ sha: "sha-large", content: "", encoding: "none", size: 1500000 }), {
          status: 200,
        });
      }
      if (opts.method === "GET" && url.includes("raced.html")) {
        if (accept.includes("raw")) return new Response("gone", { status: 404 });
        return new Response(JSON.stringify({ sha: "sha-raced", content: "", encoding: "none", size: 1500000 }), {
          status: 200,
        });
      }
      if (opts.method === "PUT" && url.includes("exists.html")) {
        return new Response('{"message":"Invalid request. \\"sha\\" wasn\'t supplied."}', { status: 422 });
      }
      if (opts.method === "DELETE" && url.includes("old.html")) {
        return new Response("{}", { status: 200 });
      }
      if (opts.method === "GET" && url.includes("broken.html")) {
        return new Response("SENSITIVE_UPSTREAM_BODY_DO_NOT_LEAK", { status: 500 });
      }
      return new Response("not found", { status: 404 });
    };

    const store = createGitHubStore({ token: "tok", repo: "acme/agent-docs", branch: "data", fetchImpl: fakeFetch });

    const large = await store.getFile("docs/demo/large.html");
    assert.equal(rawFetched, true);
    assert.equal(large.content, "<html>large-body</html>");

    // Deleted between metadata GET and raw GET -> returns null cleanly
    assert.equal(await store.getFile("docs/demo/raced.html"), null);

    // GitHub 422 without sha maps to 409 STORAGE_CONFLICT
    await assert.rejects(() => store.putFile("docs/demo/exists.html", "<p>x</p>"), {
      status: 409,
      code: "STORAGE_CONFLICT",
    });

    // deleteFile returns true on success
    assert.equal(await store.deleteFile("docs/demo/old.html", { sha: "sha-old" }), true);

    // Upstream 500 returns 502 with generic message (no raw upstream body leak)
    await assert.rejects(
      () => store.getFile("docs/demo/broken.html"),
      (err) => {
        assert.equal(err.status, 502);
        assert.doesNotMatch(err.message, /SENSITIVE_UPSTREAM_BODY/);
        return true;
      }
    );
  });
});

describe("workbench", () => {
  it("fails closed on malformed grants and rejects unrestricted wildcard patterns", () => {
    const sha256 = crypto.createHash("sha256").update("scoped").digest("hex");
    const req = { headers: { authorization: "Bearer scoped" } };
    for (const DOC_ACCESS_JSON of ["{", "{}", JSON.stringify([{ role: "editor", documents: ["*"], sha256 }])]) {
      const auth = getAuthContext(req, { DOC_ACCESS_JSON });
      assert.ok(!auth.member && !auth.isPrivileged);
    }
  });

  it("isolates a legacy URL and independently expiring snapshot links", async () => {
    let time = "2026-01-01T00:00:00Z";
    const service = createDocService(createMemoryStore(), { now: () => time });
    const slug = "review";
    const legacy = await service.createDoc({ slug, content: "one", visibility: "shared" });
    const expiresAt = "2026-01-02T00:00:00Z";
    const patch = link => service.updateDocSettings(slug, { link });
    for (const version of [undefined, true, "1.0", -1]) {
      await assert.rejects(patch({ action: "create", version }), { status: 400 });
    }
    await assert.rejects(patch({ action: "create", version: 1, expiresAt: time }), { status: 400 });
    const result = await patch({ action: "create", version: 1, label: "Client A", expiresAt });
    const pin = result.links.at(-1);
    const key = link => new URL(link.url, "https://example.org").searchParams.get("s");
    const read = link => service.getDoc(slug, { shareKey: key(link) });
    assert.equal(result.shareUrl, legacy.shareUrl);
    await service.addVersion(slug, { content: "two", note: "internal", title: "Unpublished title" });
    assert.equal((await read(legacy.links[0])).latest, 2);
    const guest = await read(pin);
    assert.equal(guest.latest, 1);
    assert.doesNotMatch(JSON.stringify(guest), /links|shareKey|Client A|internal|Unpublished title/);
    await assert.rejects(service.getVersionContent(slug, 2, { shareKey: key(pin) }), { status: 404 });
    const rotated = (await patch({ action: "rotate", id: pin.id })).links.at(-1);
    await assert.rejects(read(pin), { status: 404 });
    assert.equal((await read(rotated)).latest, 1);
    assert.equal((await service.listDocs())[0].linkCount, 2);
    const updated = await patch({ action: "revoke", id: "default" });
    assert.equal(updated.fullHistoryShared, false);
    await assert.rejects(read(legacy.links[0]), { status: 404 });
    assert.equal((await read(rotated)).latest, 1);
    time = expiresAt;
    await assert.rejects(read(rotated), { status: 404 });
    await assert.rejects(service.getVersionContent(slug, 1, { shareKey: key(rotated) }), { status: 404 });
    assert.equal((await service.listDocs())[0].visibility, "private");
    const all = (await patch({ action: "create", version: null })).links.at(-1);
    assert.equal((await read(all)).latest, 2);
    await service.updateDocSettings(slug, { visibility: "private" });
    await assert.rejects(read(all), { status: 404 });
  });

  it("guards state writes and keeps data separate from versions and replacement documents", async () => {
    const service = createDocService(createMemoryStore());
    const slug = "checklist";
    const create = () => service.createDoc({ slug, content: "app" });
    await create();
    const state = input => service.appState(slug, input);
    assert.deepEqual(await state(), { revision: 0, data: null });
    assert.deepEqual(await state({ revision: 0, data: [true] }), { revision: 1, data: [true] });
    await assert.rejects(state({ revision: 0, data: [] }), { status: 409 });
    await assert.rejects(state({ revision: 1, data: "x".repeat(65536) }), { status: 413 });
    assert.equal((await service.getDoc(slug, { isPrivileged: true })).latest, 1);
    await service.addVersion(slug, { restoreVersion: 1 });
    assert.deepEqual((await state()).data, [true]);
    await service.deleteDoc(slug);
    await create();
    assert.deepEqual(await state(), { revision: 0, data: null });
  });

  it("renders Markdown and SVG without interpreting embedded HTML, and preserves source", async () => {
    const { preview } = await import("../public/_formats.js");
    const service = createDocService(createMemoryStore());
    const raw = '<script>alert(1)</script>';
    const md = preview("# Report\n- **OK**\n" + raw + "\n[x](javascript:bad)", "md");
    assert.match(md, /<h1>Report<\/h1><ul><li><strong>OK/);
    assert.doesNotMatch(md, /<script|<a /);
    assert.doesNotMatch(preview("<svg>" + raw + "</svg>", "svg"), /<svg|<script/);
    for (const format of ["svg", "md"]) {
      await service.createDoc({ slug: format, format, content: raw });
      await assert.rejects(service.addVersion(format, { format: "html", content: raw }), { status: 400 });
      assert.equal((await service.getVersionContent(format, 1, { isPrivileged: true })).content, raw);
    }
  });

  it("only sends requested source and instructions to a configured provider and rejects truncated edits", async () => {
    const { provider, suggest } = await import("../lib/suggest.mjs");
    const env = { EDIT_API_URL: "https://provider.example/v1/chat/completions", EDIT_API_KEY: "secret", EDIT_MODEL: "edit" };
    const input = { content: "# Old", instruction: "Update", format: "md", links: ["private"] };
    assert.equal(provider({ ...env, EDIT_API_URL: "invalid" }), null);
    await assert.rejects(suggest(input, {}), { status: 503 });
    await assert.rejects(suggest({ ...input, content: "ü".repeat(65537) }, env), { status: 413 });
    const mock = finish_reason => async (url, options) => {
      assert.equal(url.href, env.EDIT_API_URL);
      assert.equal(options.headers.Authorization, "Bearer secret");
      assert.doesNotMatch(options.body, /private|secret/);
      assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content), { instruction: "Update", source: "# Old" });
      return Response.json({ choices: [{ finish_reason, message: { content: "```md\n# New\n```" } }] });
    };
    assert.equal(await suggest(input, env, mock("stop")), "# New");
    await assert.rejects(suggest(input, env, mock("length")), { status: 502 });
  });
});

describe("nested library folders", () => {
  it("rejects cycles, missing parents and ambiguous sibling names, even during promotion", async () => {
    const { change, library } = createDocService(createMemoryStore()).folders;
    const create = (name, parentId) => change({ action: "create", name, parentId });
    const a = await create("A");
    const b = await create("B", a.id);
    const c = await create("C", b.id);
    await assert.rejects(create(" a "), { code: "FOLDER_EXISTS" });
    await assert.rejects(create("Bad", "missing"), { code: "FOLDER_NOT_FOUND" });
    await assert.rejects(create("A/B"), { code: "INVALID_NAME" });
    for (const parentId of [c.id, a.id]) {
      await assert.rejects(change({ action: "move", id: a.id, parentId }), { code: "FOLDER_CYCLE" });
    }
    const other = await create("B");
    await assert.rejects(change({ action: "delete", id: a.id }), { code: "FOLDER_EXISTS" });
    await change({ action: "rename", id: other.id, name: "D" });
    await change({ action: "delete", id: a.id });
    const result = await library();
    assert.equal(result.folders.find(f => f.id === b.id).parentId, null);
    assert.equal(result.folders.find(f => f.id === c.id).parentId, b.id);
  });

  it("retries concurrent changes, moves batches atomically and preserves sharing and history", async () => {
    const store = createMemoryStore();
    const service = createDocService(store);
    const { change, library } = service.folders;
    assert.deepEqual(await library(), { docs: [], folders: [] });
    assert.equal(store.writes.length, 0);
    const [a, b] = await Promise.all(["A", "B"].map(name => change({ action: "create", name })));
    assert.equal((await library()).folders.length, 2);
    await change({ action: "move", id: b.id, parentId: a.id });
    const first = await service.createDoc({ slug: "one", visibility: "shared", content: "v1", folderId: b.id });
    await service.createDoc({ slug: "two", content: "v1" });
    const before = await service.listDocs();
    const start = store.writes.length;
    const assign = (slugs, folderId) => change({ action: "assign", slugs, folderId });
    await assert.rejects(assign(["one", "missing"], a.id), { code: "NOT_FOUND" });
    await assign(["one", "two"], a.id);
    assert.deepEqual(store.writes.slice(start), ["docs/_folders.json"]);
    assert.deepEqual(await service.listDocs(), before);
    const get = async id => (await library()).docs.find(d => d.id === id);
    assert.equal((await get("one")).folderId, a.id);
    assert.equal((await get("two")).folderId, a.id);
    await assert.rejects(service.addVersion("one", { content: "bad", folderId: "missing" }), { code: "FOLDER_NOT_FOUND" });
    const v2 = await service.addVersion("one", { content: "v2" });
    assert.equal(v2.version, 2);
    assert.equal(v2.shareUrl, first.shareUrl);
    assert.equal((await get("one")).folderId, a.id);
    await assign(["two"], b.id);
    await change({ action: "delete", id: a.id });
    assert.equal((await get("one")).folderId, null);
    assert.equal((await get("two")).folderId, b.id);
    assert.equal((await service.getDoc("one", { shareKey: first.shareKey })).latest, 2);
  });

  it("does not transfer stale assignments to replacement documents with the same slug", async () => {
    const store = createMemoryStore();
    const service = createDocService(store, { now: () => "2026-01-01T00:00:00Z" });
    const folder = await service.folders.change({ action: "create", name: "A" });
    await service.createDoc({ slug: "reuse", content: "first", folderId: folder.id });
    const stale = await store.getRawFile("docs/_folders.json");
    await service.deleteDoc("reuse");
    const cleaned = await store.getFile("docs/_folders.json");
    assert.deepEqual(JSON.parse(cleaned.content).assignments, {});
    await store.putFile("docs/_folders.json", stale, { sha: cleaned.sha });
    await service.createDoc({ slug: "reuse", content: "second" });
    assert.equal((await service.folders.library()).docs[0].folderId, null);
  });

  it("keeps placement when legacy index entries gain instance IDs on update", async () => {
    const store = createMemoryStore(), service = createDocService(store);
    const folder = await service.folders.change({ action: "create", name: "Engineering" });
    await service.createDoc({ slug: "legacy", content: "v1" });
    const old = await store.getFile("docs/_index.json");
    const data = JSON.parse(old.content);
    delete data.docs[0].stateId;
    await store.putFile("docs/_index.json", JSON.stringify(data), { sha: old.sha });
    await service.folders.change({ action: "assign", slugs: ["legacy"], folderId: folder.id });
    await service.addVersion("legacy", { content: "v2" });
    const doc = (await service.folders.library()).docs[0];
    assert.equal(doc.folderId, folder.id);
    assert.ok(!("stateId" in doc));
    assert.ok(!("folderId" in (await service.listDocs())[0]));
    const other = await service.folders.change({ action: "create", name: "QA" });
    const published = await service.addVersion("legacy", { baseVersion: 2, content: "v3", folderId: other.id });
    assert.equal(published.folderId, other.id);
    assert.equal((await service.folders.library()).docs[0].folderId, other.id);
  });

  it("reports a successful publication if a later assignment write fails", async () => {
    const store = createMemoryStore(), service = createDocService(store);
    const { id } = await service.folders.change({ action: "create", name: "A" });
    const put = store.putFile;
    store.putFile = async (path, ...args) => {
      if (path === "docs/_folders.json") throw new HttpError(502, "STORAGE_WRITE_FAILED", "test");
      return put(path, ...args);
    };
    const result = await service.createDoc({ slug: "saved", content: "ok", folderId: id });
    assert.equal(result.url, "/saved.html");
    assert.match(result.warnings.at(-1), /retry only the move/);
    assert.equal((await service.folders.library()).docs[0].folderId, null);
  });
});

describe("readable folder paths", () => {
  it("generates unique Unicode slugs, reserves routes and keeps old names on rename", async () => {
    const { change, library } = createDocService(createMemoryStore()).folders;
    const create = (name, parentId) => change({ action: "create", name, parentId });
    const first = await create("Café Reports");
    const parent = await create("技术 方案");
    assert.equal(first.slug, "cafe-reports");
    assert.equal(parent.slug, "技术-方案");
    assert.equal((await create("Cafe reports", parent.id)).slug, "cafe-reports-2");
    assert.equal((await create("日本語 소개")).slug, "日本語-소개");
    assert.equal((await create("🔎")).slug, "folder");
    assert.equal((await create("API")).slug, "api-2");
    assert.equal((await create("Templates")).slug, "templates-2");
    const renamed = await change({ action: "rename", id: first.id, name: "Monthly" });
    assert.equal(renamed.slug, "monthly");
    assert.deepEqual(renamed.aliases, ["cafe-reports"]);
    assert.equal((await create("Cafe Reports")).slug, "cafe-reports-3");
    const restored = await change({ action: "rename", id: first.id, name: "Café Reports" });
    assert.equal(restored.slug, first.slug);
    assert.equal((await library()).folders.find(f => f.id === first.id).slug, first.slug);
  });

  it("upgrades legacy folders lazily and resolves only the document's actual path", async () => {
    const store = createMemoryStore();
    const service = createDocService(store);
    const path = "docs/_folders.json";
    await store.putFile(path, JSON.stringify({ folders: [
      { name: "工程", id: "a", parentId: null }, { name: "Docs", id: "b", parentId: "a" },
      { name: "Docs", id: "c", parentId: null },
    ], assignments: {} }));
    const { library, change } = service.folders;
    assert.deepEqual((await library()).folders.map(f => f.slug), ["工程", "docs", "docs-2"]);
    assert.equal(store.writes.length, 1);
    const created = await service.createDoc({ slug: "demo", content: "test", folderId: "b" });
    assert.equal(created.url, "/docs/demo.html");
    const open = () => service.getDoc("demo", { isPrivileged: true, includeFolder: true });
    assert.deepEqual((await open()).folderPath.map(f => f.name), ["工程", "Docs"]);
    await change({ action: "move", id: "b", parentId: "c" });
    assert.deepEqual((await open()).folderPath.map(f => f.slug), ["docs-2", "docs"]);
    await change({ action: "assign", folderId: "a", slugs: ["demo"] });
    assert.equal(decodeURI((await open()).url), "/工程/demo.html");
    await change({ action: "delete", id: "a" });
    assert.equal((await open()).url, "/demo.html");
  });

  it("strips leading numeric ordering prefixes from slugs without altering names or aliases", async () => {
    const { change, library } = createDocService(createMemoryStore()).folders;
    const create = (name, parentId) => change({ action: "create", name, parentId });

    const cases = [
      ["01.xxx xxx", "xxx-xxx"],
      ["02。xxx", "xxx"],
      ["03-xxx", "xxx-2"],
      ["04：架构设计", "架构设计"],
      ["05: API Docs", "api-docs"],
      ["06.a.b-c", "ab-c"],
    ];
    for (const [name, expected] of cases) {
      const folder = await create(name);
      assert.equal(folder.name, name);
      assert.equal(folder.slug, expected);
    }

    // Verify "03-xxx" without collision and "2026 Q1" (no delimiter after digits)
    const solo = createDocService(createMemoryStore()).folders;
    assert.equal((await solo.change({ action: "create", name: "03-xxx" })).slug, "xxx");
    assert.equal((await solo.change({ action: "create", name: "2026 Q1" })).slug, "2026-q1");

    // Edge cases that fall back to full name (use separate store to avoid dedup between "01"s)
    for (const name of ["01.", "01.   ", "01.---"]) {
      const edge = createDocService(createMemoryStore()).folders;
      assert.equal((await edge.change({ action: "create", name })).slug, "01");
    }

    // Legacy record with trailing whitespace keeps exact raw name and falls back to full name
    const store = createMemoryStore();
    await store.putFile("docs/_folders.json", JSON.stringify({
      folders: [{ id: "ws", name: "01.   ", parentId: null }],
      assignments: {},
    }));
    const legacy = await createDocService(store).folders.library();
    assert.equal(legacy.folders[0].slug, "01");

    // Reserved-word collision dedup and rename alias preservation
    const api1 = await create("01.API");
    const api2 = await create("02.API");
    assert.equal(api1.slug, "api-2");
    assert.equal(api2.slug, "api-3");

    const renamed = await change({ action: "rename", id: api1.id, name: "03.Overview" });
    assert.equal(renamed.name, "03.Overview");
    assert.equal(renamed.slug, "overview");
    assert.deepEqual(renamed.aliases, ["api-2"]);
    assert.equal((await library()).folders.find(f => f.id === api1.id).slug, "overview");
  });
});
