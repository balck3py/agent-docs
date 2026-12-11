import { generateShareKey, safeEqual } from "./auth.mjs";
import { HttpError, MAX_CONTENT_BYTES } from "./http.mjs";

const SLUG_REGEX = /^[a-z0-9]+(-[a-z0-9]+){0,9}$/;
const MAX_SLUG_LENGTH = 80;
const RESERVED_SLUGS = new Set(["index"]);
const SUPPORTED_FORMATS = new Set(["html"]);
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
    throw new HttpError(400, "UNSUPPORTED_FORMAT", `Unsupported format '${normalized}'. Supported in v1: html`);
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
  return {
    id: meta.id,
    title: meta.title,
    format: meta.format,
    visibility: meta.visibility,
    latest: meta.latest,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
  };
}

function formatMetaResponse(meta, { isPrivileged, origin = "" }) {
  const urls = buildDocUrls(meta.id, isPrivileged ? meta.shareKey : null, origin);
  const base = {
    id: meta.id,
    title: meta.title,
    format: meta.format,
    visibility: meta.visibility,
    latest: meta.latest,
    createdAt: meta.createdAt,
    updatedAt: meta.updatedAt,
    versions: meta.versions,
    url: urls.url,
    isOwner: Boolean(isPrivileged),
  };
  if (isPrivileged) {
    base.shareKey = meta.shareKey || null;
    base.shareUrl = urls.shareUrl;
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

  async function upsertSnapshot(filePath, content, message) {
    try {
      await store.putFile(filePath, content, { message });
    } catch (err) {
      // Recover cleanly if a previous partial failure or delete left an orphaned snapshot file.
      if (err instanceof HttpError && err.status === 409) {
        const existing = await store.getFile(filePath);
        await store.putFile(filePath, content, { message, sha: existing?.sha });
        return;
      }
      throw err;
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

  function assertReadAccess(meta, { isPrivileged = false, shareKey = null } = {}) {
    if (isPrivileged) return;
    if (meta.visibility === "shared" && meta.shareKey && shareKey && safeEqual(String(shareKey), meta.shareKey)) {
      return;
    }
    throw new HttpError(404, "NOT_FOUND", "Document not found");
  }

  async function listDocs({ origin = "" } = {}) {
    const file = await store.getFile(INDEX_PATH);
    if (!file) return [];
    let parsed;
    try {
      parsed = JSON.parse(file.content);
    } catch {
      return [];
    }
    const docs = Array.isArray(parsed?.docs) ? parsed.docs : [];
    return docs.map((d) => ({
      ...d,
      url: buildDocUrls(d.id, null, origin).url,
    }));
  }

  async function createDoc(input, { origin = "" } = {}) {
    const slug = resolveCreateSlug(input || {});
    const format = validateFormat(input?.format);
    const { content, size } = validateContent(input?.content);
    const visibility = validateVisibility(input?.visibility || "private");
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
    const fileName = versionFileName(version, format);

    // Write immutable snapshot first so meta.json never points to a missing file.
    await upsertSnapshot(versionPath(slug, version, format), content, `docs(${slug}): create ${fileName}`);

    const meta = {
      id: slug,
      title,
      format,
      visibility,
      shareKey,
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

    return {
      ...formatMetaResponse(meta, { isPrivileged: true, origin }),
      version,
    };
  }

  async function addVersion(rawSlug, input, { origin = "" } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", `Document '${slug}' not found`);
    }

    const { meta, sha } = record;
    const format = validateFormat(input?.format || meta.format);
    const { content, size } = validateContent(input?.content);
    const nextVersion = meta.latest + 1;
    const timestamp = now();
    const fileName = versionFileName(nextVersion, format);
    const title = input?.title !== undefined ? sanitizeText(input.title, { maxLen: 160, fallback: meta.title }) : meta.title;
    const note = sanitizeText(input?.note, { maxLen: 300, fallback: `Version ${nextVersion}` });

    // Write immutable snapshot first so meta.json never references a missing version.
    await upsertSnapshot(versionPath(slug, nextVersion, format), content, `docs(${slug}): add ${fileName}`);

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

    return {
      ...formatMetaResponse(nextMeta, { isPrivileged: true, origin }),
      version: nextVersion,
    };
  }

  async function getDoc(rawSlug, { isPrivileged = false, shareKey = null, version = null, includeContent = false, origin = "" } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", "Document not found");
    }
    const { meta } = record;
    assertReadAccess(meta, { isPrivileged, shareKey });

    const out = formatMetaResponse(meta, { isPrivileged, origin });
    if (!includeContent) return out;

    const targetVer = version === null || version === undefined ? meta.latest : parseVersionNumber(version);
    const entry = meta.versions.find((v) => v.v === targetVer);
    if (!entry) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Version ${targetVer} not found`);
    }
    const raw = await store.getRawFile(`docs/${slug}/${entry.file}`);
    if (raw === null) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Snapshot for version ${targetVer} not found`);
    }
    return {
      ...out,
      version: targetVer,
      content: raw,
    };
  }

  async function getVersionContent(rawSlug, rawVersion, { isPrivileged = false, shareKey = null } = {}) {
    const slug = validateSlug(rawSlug);
    const version = parseVersionNumber(rawVersion);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", "Document not found");
    }
    const { meta } = record;
    assertReadAccess(meta, { isPrivileged, shareKey });

    const entry = meta.versions.find((v) => v.v === version);
    if (!entry) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Version ${version} not found`);
    }
    const content = await store.getRawFile(`docs/${slug}/${entry.file}`);
    if (content === null) {
      throw new HttpError(404, "VERSION_NOT_FOUND", `Snapshot for version ${version} not found`);
    }
    return {
      slug,
      version,
      format: entry.format || meta.format || "html",
      content,
    };
  }

  async function updateDocSettings(rawSlug, input, { origin = "" } = {}) {
    const slug = validateSlug(rawSlug);
    const record = await readMetaRecord(slug);
    if (!record) {
      throw new HttpError(404, "NOT_FOUND", `Document '${slug}' not found`);
    }
    const { meta, sha } = record;
    let nextVisibility = meta.visibility;
    let nextShareKey = meta.shareKey || null;

    if (input?.visibility === "private" && input?.rotateShareKey === true) {
      throw new HttpError(
        400,
        "INVALID_REQUEST",
        "Cannot set visibility to 'private' and rotateShareKey at the same time"
      );
    }

    if (input?.visibility !== undefined) {
      nextVisibility = validateVisibility(input.visibility);
      if (nextVisibility === "private") {
        nextShareKey = null;
      } else if (!nextShareKey) {
        nextShareKey = generateShareKey();
      }
    }
    if (input?.rotateShareKey === true) {
      nextVisibility = "shared";
      nextShareKey = generateShareKey();
    }

    const nextTitle =
      input?.title !== undefined ? sanitizeText(input.title, { maxLen: 160, fallback: meta.title }) : meta.title;

    const nextMeta = {
      ...meta,
      title: nextTitle,
      visibility: nextVisibility,
      shareKey: nextShareKey,
      updatedAt: now(),
    };

    await store.putFile(metaPath(slug), `${JSON.stringify(nextMeta, null, 2)}\n`, {
      message: `docs(${slug}): update settings`,
      sha,
    });
    await syncIndexUpsert(nextMeta);

    return formatMetaResponse(nextMeta, { isPrivileged: true, origin });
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

    // Clean snapshot files so recreating the same slug later never hits existing-file conflicts.
    for (const v of meta.versions || []) {
      await store.deleteFile(`docs/${slug}/${v.file}`, {
        message: `docs(${slug}): remove ${v.file}`,
      }).catch(() => {});
    }

    return { deleted: true, id: slug };
  }

  return {
    listDocs,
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
