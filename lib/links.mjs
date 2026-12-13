import { randomUUID } from "node:crypto";
import { generateShareKey, safeEqual } from "./auth.mjs";
import { HttpError } from "./http.mjs";

// Old documents have one unnamed link. No migration or key rotation on read.
export function linksOf(meta) {
  if (Array.isArray(meta.links)) return meta.links;
  if (meta.visibility !== "shared" || !meta.shareKey) return [];
  return [{
    id: "default", key: meta.shareKey, label: "Original link", expiresAt: null,
    version: meta.shareVersion ?? null, title: meta.shareTitle ?? meta.title,
  }];
}

export function active(link, now) {
  return link.expiresAt == null || Date.parse(link.expiresAt) > Date.parse(now);
}

export function guestView(meta, key, now) {
  const link = linksOf(meta).find(l => safeEqual(key, l.key) && active(l, now));
  if (!link) throw new HttpError(404, "NOT_FOUND", "Document not found");
  return { ...meta, shareVersion: link.version, shareTitle: link.title };
}

function invalid(message) {
  throw new HttpError(400, "INVALID_REQUEST", message);
}

function scope(value) {
  if (value === null) return null;
  if (!["number", "string"].includes(typeof value) || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) {
    invalid("Choose a version or explicit null");
  }
  return Number(value);
}

function issue(meta, input, now, id = randomUUID()) {
  const version = scope(input.version);
  if (version && !meta.versions.some(v => v.v === version)) throw new HttpError(404, "VERSION_NOT_FOUND", "Version not found");
  let expiresAt = null;
  if (input.expiresAt != null) {
    const time = Date.parse(input.expiresAt);
    if (typeof input.expiresAt !== "string" || !Number.isFinite(time) || time <= Date.parse(now)) invalid("Choose a future expiry date");
    expiresAt = new Date(time).toISOString();
  }
  const label = typeof input.label === "string" ? input.label.trim().slice(0, 64) : "";
  return { id, version, key: generateShareKey(), expiresAt, label: label || "Share link", title: meta.title };
}

export function updateLinks(meta, input, now) {
  const links = [...linksOf(meta)];
  const { link, visibility, rotateShareKey, shareVersion } = input;
  if (link !== undefined) {
    if (!link || [visibility, rotateShareKey, shareVersion].some(v => v !== undefined)) invalid("Use one link operation at a time");
    if (link.action === "create") {
      links.push(issue(meta, link, now));
    } else {
      const i = links.findIndex(l => l.id === link.id);
      if (i < 0) throw new HttpError(404, "LINK_NOT_FOUND", "Link not found");
      if (link.action === "revoke") links.splice(i, 1);
      else if (link.action === "rotate") links[i] = { ...links[i], key: generateShareKey() };
      else invalid("Choose create, revoke or rotate");
    }
  } else if (visibility === "private") {
    if (rotateShareKey || shareVersion !== undefined) invalid("Cannot revoke and modify sharing together");
    return [];
  } else {
    if (visibility !== undefined && visibility !== "shared") invalid("Invalid visibility");
    const i = links.findIndex(l => l.id === "default");
    const current = links[i];
    if (rotateShareKey && !current) throw new HttpError(409, "NOT_SHARED", "No default link to rotate");
    if (shareVersion !== undefined && !current && !visibility) invalid("shareVersion requires shared visibility");
    if (!current && visibility === "shared") {
      links.unshift(issue(meta, { version: shareVersion === undefined ? null : shareVersion }, now, "default"));
    } else if (current) {
      if (shareVersion !== undefined && current.version !== scope(shareVersion)) {
        links[i] = issue(meta, { version: shareVersion }, now, "default");
      } else if (rotateShareKey) links[i] = { ...current, key: generateShareKey() };
    }
  }
  if (links.length > 50) invalid("Remove unused links before creating more (limit 50)");
  return links;
}
