import { createFolders } from "./folders.mjs";
import { authoringWarnings } from "./authoring.mjs";
import { randomUUID } from "node:crypto";
import { linksOf, guestView, updateLinks, active } from "./links.mjs";
import { generateShareKey } from "./auth.mjs";
import { HttpError, MAX_CONTENT_BYTES } from "./http.mjs";

const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+){0,9}$/;
const MAX_SLUG_LENGTH = 80;
const RESERVED_SLUGS = new Set(["index"]);
const SUPPORTED_FORMATS = new Set(["html", "md", "svg"]);
const INDEX_PATH = "docs/_index.json";

export function validateSlug(rawSlug) {
  if (typeof rawSlug !== "string") {
    throw new HttpError(
      400,
      "INVALID_SLUG",
      "slug must be 1-10 lowercase English kebab-case words (e.g. user-account)"
    );
  }
  const slug = rawSlug.trim().toLowerCase();
  if (!slug || slug.length > MAX_SLUG_LENGTH || !SLUG_REGEX.test(slug)) {
    throw new HttpError(
      400,
      "INVALID_SLUG",
      "slug must be 1-10 lowercase English kebab-case words (max 80 chars, e.g. user-account)"
    );
  }
  if (RESERVED_SLUGS.has(slug)) {
    throw new HttpError(400, "RESERVED_SLUG", `slug '${slug}' is reserved`);
  }
  return slug;
}

export function deriveSlugFromTitle(title) {
  if (typeof title !== "string") return "";
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) return "";
  const words = cleaned.split("-").filter(Boolean).slice(0, 10);
  let slug = words.join("-");
  while (slug.length > MAX_SLUG_LENGTH && words.length > 1) {
    words.pop();
    slug = words.join("-");
  }
  if (slug.length > MAX_SLUG_LENGTH) {
    slug = slug.slice(0, MAX_SLUG_LENGTH).replace(/-+$/, "");
  }
  return slug;
}

function resolveCreateSlug({ slug, id, title }) {
  const explicit = slug ?? id;
  if (explicit !== undefined && explicit !== null && String(explicit).trim() !== "") {
    return validateSlug(String(explicit));
  }
  const derived = deriveSlugFromTitle(title);
  if (!derived || RESERVED_SLUGS.has(derived)) {
    throw new HttpError(
      400,
      "SLUG_REQUIRED",
      "slug is required (1-10 lowercase English kebab-case words summarizing the requirement, e.g. user-account)"
    );
  }
  return validateSlug(derived);
}

function validateFormat(format = "html") {
  const normalized = String(format || "html").trim().toLowerCase();
  if (!SUPPORTED_FORMATS.has(normalized)) {
    throw new HttpError(400, "UNSUPPORTED_FORMAT", `Unsupported format '${normalized}'. Supported formats: html, md, svg`);
  }
  return normalized;
}

function validateContent(content) {
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new HttpError(400, "INVALID_CONTENT", "content must be a non-empty string");
  }
  const size = Buffer.byteLength(content, "utf8");
  if (size > MAX_CONTENT_BYTES) {
    throw new HttpError(413, "PAYLOAD_TOO_LARGE", `content exceeds ${MAX_CONTENT_BYTES} bytes limit`);
  }
  return { content, size };
}

function validateVisibility(visibility = "private") {
  if (visibility !== "private" && visibility !== "shared") {
    throw new HttpError(400, "INVALID_VISIBILITY", "visibility must be 'private' or 'shared'");
  }
  return visibility;
}

function sanitizeText(value, { maxLen = 200, fallback = "" } = {}) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed || fallback;
}

function metaPath(slug) {
  return `docs/${slug}/meta.json`;
}

function versionFileName(version, format) {
  return `v${version}.${format}`;
}

function versionPath(slug, version, format) {
  return `docs/${slug}/${versionFileName(version, format)}`;
}

export function buildDocUrls(slug, shareKey, origin = "") {
  const base = origin ? origin.replace(/\/+$/, "") : "";
  const url = `${base}/${slug}.html`;
  const shareUrl = shareKey ? `${url}?s=${encodeURIComponent(shareKey)}` : null;
  return { url, shareUrl };
}

function toIndexEntry(meta) {
  const expiries = linksOf(meta).map(l => l.expiresAt);
  return {
    id: meta.id,
    stateId: meta.stateId,
    expires: expiries,
    title: meta.title,
    format: meta.format,
    visibility: meta.visibility,
    shareVersion: meta.shareVersion ?? null,
    latest: meta.latest,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
  };
}

function formatMetaResponse(meta, { isPrivileged, origin = "", time }) {
  const urls = buildDocUrls(meta.id, null, origin);
  const pinned = !isPrivileged && meta.shareVersion != null;
  const versions = pinned ? meta.versions.filter((v) => v.v === meta.shareVersion) : meta.versions;
  if (pinned && versions.length !== 1) throw new HttpError(404, "NOT_FOUND", "Document not found");
  const base = {
    id: meta.id,
    title: meta.title,
    format: meta.format,
    visibility: meta.visibility,
    shareVersion: meta.shareVersion ?? null,
    latest: meta.latest,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    versions,
    url: urls.url,
    isOwner: Boolean(isPrivileged),
  };
  if (pinned) {
    // Keep subsequent renames, timestamps and version notes out of this view.
    base.latest = meta.shareVersion;
    base.title = meta.shareTitle || meta.id;
    base.updatedAt = versions[0].at;
  }
  if (isPrivileged) {
    base.links = linksOf(meta).map(link => {
      const url = buildDocUrls(meta.id, link.key, origin).shareUrl;
      return {
        id: link.id, label: link.label, version: link.version, expiresAt: link.expiresAt,
        expired: !active(link, time), url: link.version ? url + "&v=" + link.version : url,
      };
    });
    base.fullHistoryShared = base.links.some(l => !l.expired && l.version === null);
    base.writable = true;
    base.shareKey = meta.shareKey || null;
    base.shareUrl = base.links.find(link => link.id === "default")?.url ?? null;
    base.visibility = base.links.some(l => !l.expired) ? "shared" : "private";
  }
  return base;
}

export function createDocService(store, { now = () => new Date().toISOString() } = {}) {
  async function readMetaRecord(slug) {
    const file = await store.getFile(metaPath(slug));
    if (!file) return null;
    try {
      return { meta: JSON.parse(file.content), sha: file.sha };
    } catch {
      throw new HttpError(500, "CORRUPT_META", `Metadata for '${slug}' is invalid JSON`);
    }
  }

  async function updateJsonWithRetry(filePath, updater, { message, maxRetries = 2 } = {}) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const existing = await store.getFile(filePath);
      const current = existing ? JSON.parse(existing.content) : null;
      const next = await updater(current);
      const serialized = `${JSON.stringify(next, null, 2)}\n`;
      try {
        await store.putFile(filePath, serialized, {
          message: message || `Update ${filePath}`,
          sha: existing?.sha,
        });
        return next;
      } catch (err) {
        if (err instanceof HttpError && err.status === 409 && attempt < maxRetries) {
          continue;
        }
        throw err;
      }
    }
    throw new HttpError(409, "STORAGE_CONFLICT", `Failed to update ${filePath} after retries`);
  }

  async function writeSnapshot(slug, version, format, content) {
    const file = versionFileName(version, format);
    const message = `docs(${slug}): add ${file}`;
    try {
      await store.putFile(versionPath(slug, version, format), content, { message });
      return file;
    } catch (err) {
      if (!(err instanceof HttpError) || err.status !== 409) throw err;
      // Another writer may be about to publish this file. Never overwrite it.
      // The meta.json SHA check decides which candidate becomes visible.
      const candidate = `v${version}-${randomUUID()}.${format}`;
      await store.putFile(`docs/${slug}/${candidate}`, content, { message });
      return candidate;
    }
  }

  async function syncIndexUpsert(meta) {
    const entry = toIndexEntry(meta);
    await updateJsonWithRetry(
      INDEX_PATH,
      (current) => {
        const docs = Array.isArray(current?.docs) ? current.docs.filter((d) => d.id !== meta.id) : [];
        docs.unshift(entry);
        return { docs };
      },
      { message: `index: upsert ${meta.id}` }
    );
  }

  async function syncIndexRemove(slug) {
    await updateJsonWithRetry(
      INDEX_PATH,
      (current) => {
        const docs = Array.isArray(current?.docs) ? current.docs.filter((d) => d.id !== slug) : [];
        return { docs };
      },
      { message: `index: remove ${slug}` }
    );
  }

  const folders = createFolders({ store, readIndex, updateJsonWithRetry, now });

  async function listDocs({ origin = "" } = {}) {
    return (await readIndex()).map(({ stateId, ...doc }) => ({ ...doc, url: buildDocUrls(doc.id, null, origin).url }));
  }

  async function readIndex() {
    const file = await store.getFile(INDEX_PATH);
    if (!file) return [];
    let parsed;
    try {
      parsed = JSON.parse(file.content);
    } catch {
      return [];
    }
    const docs = Array.isArray(parsed?.docs) ? parsed.docs : [];
    const time = now();
    return docs.map(({ expires, ...doc }) => {
      if (expires) {
        doc.linkCount = expires.filter(expiresAt => active({ expiresAt }, time)).length;
        doc.visibility = doc.linkCount ? "shared" : "private";
      }
      return doc;
    });
  }

  async function createDoc(input, { origin = "" } = {}) {
    const slug = resolveCreateSlug(input || {});
    const format = validateFormat(input?.format);
    const { content, size } = validateContent(input?.content);
    const visibility = validateVisibility(input?.visibility || "private");
    if (input?.shareVersion != null && (visibility !== "shared" || parseVersionNumber(input.shareVersion) !== 1)) {
      throw new HttpError(400, "INVALID_REQUEST", "Only a shared v1 can be pinned on creation");
    }
    const title = sanitizeText(input?.title, { maxLen: 160, fallback: slug });
    const note = sanitizeText(input?.note, { maxLen: 300, fallback: "Initial version" });

    const existing = await readMetaRecord(slug);
    if (existing) {
      throw new HttpError(
        409,
        "DOC_EXISTS",
        `Document '${slug}' already exists; use PUT /api/docs/${slug} to publish a new version or choose another slug`
      );
    }

    const timestamp = now();
    const shareKey = visibility === "shared" ? generateShareKey() : null;
    const version = 1;
    await folders.validateDestination(input?.folderId);
    const fileName = await writeSnapshot(slug, version, format, content);

    const meta = {
      id: slug,
      stateId: randomUUID(),
      title,
      format,
      visibility,
      shareKey,
      shareVersion: input?.shareVersion != null ? 1 : null,
      shareTitle: input?.shareVersion != null ? title : null,
      latest: version,
      createdAt: timestamp,
      updatedAt: timestamp,
      versions: [
        {
          v: version,
          file: fileName,
          format,
          at: timestamp,
          note,
          size,
        },
      ],
    };

    try {
      await store.putFile(metaPath(slug), `${JSON.stringify(meta, null, 2)}\n`, {
        message: `docs(${slug}): init meta.json`,
      });
    } catch (err) {
      if (err instanceof HttpError && err.status === 409) {
        throw new HttpError(
          409,
          "DOC_EXISTS",
          `Document '${slug}' already exists; use PUT /api/docs/${slug} to publish a new version or choose another slug`
        );
      }
      throw err;
    }
    await syncIndexUpsert(meta);

    return folders.placePublished(meta, input?.folderId, {
      ...formatMetaResponse(meta, { isPrivileged: true, origin, time: now() }),
      warnings: authoringWarnings(content, format),
      version,
    });
  }

  async function addVersion(rawSlug, input, { origin = "", includeFolder = false } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", `Document '${slug}' not found`);
    }

    const { meta, sha } = record;
    if (input?.baseVersion !== undefined && parseVersionNumber(input.baseVersion) !== meta.latest) {
      throw new HttpError(409, "STALE_VERSION", "Newer version available. Refresh before saving.");
    }
    let source = input?.content;
    let restoredFrom;
    if (input?.restoreVersion !== undefined) {
      if (source !== undefined) throw new HttpError(400, "INVALID_REQUEST", "Choose content or restoreVersion");
      restoredFrom = parseVersionNumber(input.restoreVersion);
      const entry = meta.versions.find((item) => item.v === restoredFrom);
      if (!entry) throw new HttpError(404, "VERSION_NOT_FOUND", "Version not found");
      source = await store.getRawFile(`docs/${slug}/${entry.file}`);
      if (source === null) throw new HttpError(404, "VERSION_NOT_FOUND", "Snapshot not found");
    }
    const format = validateFormat(input?.format || meta.format);
    if (format !== meta.format) throw new HttpError(400, "FORMAT_MISMATCH", "Use a new document for a different format");
    const { content, size } = validateContent(source);
    const nextVersion = meta.latest + 1;
    const timestamp = now();
    await folders.validateDestination(input?.folderId);
    const fileName = await writeSnapshot(slug, nextVersion, format, content);
    const title = input?.title !== undefined ? sanitizeText(input.title, { maxLen: 160, fallback: meta.title }) : meta.title;
    const note = sanitizeText(input?.note, {
      maxLen: 300,
      fallback: restoredFrom ? `Restored from v${restoredFrom}` : `Version ${nextVersion}`,
    });

    const nextMeta = {
      ...meta,
      title,
      format,
      latest: nextVersion,
      updatedAt: timestamp,
      versions: [
        ...meta.versions,
        {
          v: nextVersion,
          ...(restoredFrom ? { restoredFrom } : {}),
          file: fileName,
          format,
          at: timestamp,
          note,
          size,
        },
      ],
    };

    await store.putFile(metaPath(slug), `${JSON.stringify(nextMeta, null, 2)}\n`, {
      message: `docs(${slug}): update meta to v${nextVersion}`,
      sha,
    });
    await syncIndexUpsert(nextMeta);

    return folders.placePublished(nextMeta, input?.folderId, {
      ...formatMetaResponse(nextMeta, { isPrivileged: true, origin, time: now() }),
      warnings: authoringWarnings(content, format),
      version: nextVersion,
    }, includeFolder);
  }

  async function getDoc(rawSlug, { isPrivileged = false, shareKey = null, version = null, includeContent = false, includeFolder = false, origin = "" } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", "Document not found");
    }
    const { meta } = record;
    const time = now();
    const visible = isPrivileged ? meta : guestView(meta, shareKey, time);
    const out = formatMetaResponse(visible, { isPrivileged, origin, time });
    const targetVer = version == null ? out.latest : parseVersionNumber(version);
    const entry = out.versions.find((v) => v.v === targetVer);
    if (!entry) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Version ${targetVer} not found`);
    }
    const details = includeFolder && isPrivileged && !shareKey ? folders.locate(meta, out) : out;
    if (!includeContent) return details;
    const [resolved, raw] = await Promise.all([details, store.getRawFile(`docs/${slug}/${entry.file}`)]);
    if (raw === null) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Snapshot for version ${targetVer} not found`);
    }
    return {
      ...resolved,
      version: targetVer,
      content: raw,
    };
  }

  async function getVersionContent(rawSlug, rawVersion, { isPrivileged = false, shareKey = null } = {}) {
    const doc = await getDoc(rawSlug, { isPrivileged, shareKey, version: rawVersion, includeContent: true });
    return { slug: doc.id, version: doc.version, format: doc.format, content: doc.content };
  }

  async function updateDocSettings(rawSlug, input, { origin = "" } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", `Document '${slug}' not found`);
    }
    const { meta, sha } = record;
    const title = sanitizeText(input?.title, { maxLen: 160, fallback: meta.title });
    const updatedAt = now();
    const links = updateLinks({ ...meta, title }, input, updatedAt);
    const legacy = links.find(link => link.id === "default");
    const nextMeta = {
      ...meta, title, links, updatedAt,
      visibility: links.length ? "shared" : "private",
      shareKey: legacy?.key ?? null,
      shareVersion: legacy?.version ?? null,
      shareTitle: legacy?.title ?? null,
    };

    await store.putFile(metaPath(slug), `${JSON.stringify(nextMeta, null, 2)}\n`, {
      message: `docs(${slug}): update settings`,
      sha,
    });
    await syncIndexUpsert(nextMeta);

    return folders.locate(nextMeta, formatMetaResponse(nextMeta, { isPrivileged: true, origin, time: now() }));
  }

  // App state is independent of immutable document history. Only authenticated
  // editors can explicitly read or save it. Never expose state in a share response.
  function statePath(meta) {
    const instance = meta.stateId || encodeURIComponent(meta.createdAt);
    return `docs/${meta.id}/state-${instance}.json`;
  }

  async function appState(rawSlug, input) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) throw new HttpError(404, "NOT_FOUND", "Document not found");
    const path = statePath(record.meta);
    const file = await store.getFile(path);
    const current = file ? JSON.parse(file.content) : { revision: 0, data: null };
    if (input === undefined) return current;
    if (input.revision !== current.revision) throw new HttpError(409, "STALE_STATE", "Load the latest data before saving");
    if (!Object.hasOwn(input, "data")) throw new HttpError(400, "INVALID_STATE", "Expected a data field");
    const next = { revision: current.revision + 1, data: input.data };
    const serialized = JSON.stringify(next);
    if (Buffer.byteLength(serialized) > 65536) throw new HttpError(413, "STATE_TOO_LARGE", "Maximum data size is 64 KiB");
    await store.putFile(path, serialized, { sha: file?.sha, message: `docs(${slug}): save app state` });
    return next;
  }

  async function deleteDoc(rawSlug) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", `Document '${slug}' not found`);
    }
    const { meta, sha } = record;

    // Remove meta.json first so the doc disappears immediately; Git history keeps full audit trail.
    await store.deleteFile(metaPath(slug), {
      message: `docs(${slug}): delete meta.json`,
      sha,
    });
    await syncIndexRemove(slug);
    await folders.forget(meta).catch(() => {});
    await store.deleteFile(statePath(meta), { message: `docs(${slug}): remove app state` }).catch(() => {});

    // Clean snapshot files so recreating the same slug later never hits existing-file conflicts.
    for (const v of meta.versions || []) {
      await store.deleteFile(`docs/${slug}/${v.file}`, {
        message: `docs(${slug}): remove ${v.file}`,
      }).catch(() => {});
    }

    return { deleted: true, id: slug };
  }

  return {
    folders,
    listDocs,
    appState,
    createDoc,
    addVersion,
    getDoc,
    getVersionContent,
    updateDocSettings,
    deleteDoc,
  };
}

export function parseVersionNumber(raw) {
  const str = String(raw ?? "").trim();
  if (!/^[1-9]\d*$/.test(str)) {
    throw new HttpError(400, "INVALID_VERSION", "version must be a positive integer");
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num)) {
    throw new HttpError(400, "INVALID_VERSION", "version is out of range");
  }
  return num;
}
