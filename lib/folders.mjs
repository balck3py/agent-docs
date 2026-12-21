import { slugify } from "slugify-multilang";
import { randomUUID } from "node:crypto";
import { HttpError } from "./http.mjs";

const path = "docs/_folders.json";

const LEADING_ORDER_RE = /^\s*\d+\s*[.。．\-－:：]\s*(.+)$/;
function slugSource(name) {
  const match = name.match(LEADING_ORDER_RE);
  return match?.[1]?.trim() ? match[1] : name;
}

// A short global slug identifies a folder regardless of its nesting depth.
// Old records are upgraded deterministically in memory and persisted on the next write.
function ensureSlugs(folders) {
  const used = new Set(["api", "templates", "agent-docs", "index"]);
  for (const folder of folders) {
    if (folder.slug) used.add(folder.slug);
    for (const alias of folder.aliases || []) used.add(alias);
  }
  for (const folder of folders) {
    if (folder.slug) continue;
    const base =
      slugify(slugSource(folder.name).replace(/_/g, " ")).normalize("NFC") ||
      slugify(folder.name.replace(/_/g, " ")).normalize("NFC") ||
      "folder";
    let slug = base;
    for (let n = 2; used.has(slug) && !folder.aliases?.includes(slug); n++) slug = base + "-" + n;
    folder.slug = slug;
    if (folder.aliases) folder.aliases = folder.aliases.filter(alias => alias !== slug);
    used.add(slug);
  }
}

function state(value) {
  if (value === null) return { folders: [], assignments: {} };
  if (!Array.isArray(value.folders) || !value.assignments || typeof value.assignments !== "object" ||
      Array.isArray(value.assignments)) {
    throw new HttpError(500, "INVALID_FOLDERS", "Invalid library folder data");
  }
  ensureSlugs(value.folders);
  return value;
}

function folderName(raw) {
  const name = typeof raw === "string" ? raw.trim().normalize("NFC") : "";
  if (!name || name.length > 100 || /[\p{Cc}/\\]/u.test(name)) {
    throw new HttpError(400, "INVALID_NAME", "Use 1–100 characters without slashes or control characters.");
  }
  return name;
}

function lookup(folders, id) {
  const folder = folders.find(f => f.id === id);
  if (!folder) throw new HttpError(404, "FOLDER_NOT_FOUND", "Folder not found. Refresh the library.");
  return folder;
}

function validateTree(folders) {
  const byId = new Map(folders.map(f => [f.id, f]));
  const names = new Set(), checked = new Set();
  for (const folder of folders) {
    const key = JSON.stringify([folder.parentId, folder.name.toLowerCase()]);
    if (names.has(key)) {
      throw new HttpError(409, "FOLDER_EXISTS", "Two folders would have the same name here. Rename one first.");
    }
    names.add(key);
    const ancestors = new Set();
    let id = folder.id;
    while (id !== null && !checked.has(id)) {
      if (ancestors.has(id)) throw new HttpError(409, "FOLDER_CYCLE", "A folder cannot contain itself.");
      ancestors.add(id);
      const parent = byId.get(id);
      if (!parent) throw new HttpError(404, "FOLDER_NOT_FOUND", "Parent folder not found.");
      id = parent.parentId;
    }
    for (const ancestor of ancestors) checked.add(ancestor);
  }
}

function assignment(doc, folderId) {
  return { folderId, createdAt: doc.createdAt, stateId: doc.stateId };
}

function belongs(entry, doc) {
  // Older index rows predate stateId. Retain their assignments after the next publish.
  return entry && entry.createdAt === doc.createdAt && (!entry.stateId || entry.stateId === doc.stateId);
}

export function createFolders({ store, readIndex, updateJsonWithRetry, now }) {
  async function read() {
    const file = await store.getFile(path);
    return state(file ? JSON.parse(file.content) : null);
  }

  // An unavailable folder index must never prevent opening an existing snapshot.
  async function locate(meta, result, data) {
    try {
      const { folders, assignments } = data ?? await read();
      const entry = assignments[meta.id];
      if (!belongs(entry, meta)) return result;
      const byId = new Map(folders.map(f => [f.id, f]));
      const trail = [], seen = new Set();
      let id = entry.folderId;
      while (id !== null) {
        const folder = byId.get(id);
        if (!folder || seen.has(id)) return result;
        seen.add(id);
        trail.push({ name: folder.name, slug: folder.slug });
        id = folder.parentId;
      }
      if (!trail.length) return result;
      const base = result.url.slice(0, result.url.lastIndexOf("/"));
      const url = base + "/" + encodeURIComponent(trail[0].slug) + "/" + meta.id + ".html";
      return { ...result, url, folderId: entry.folderId, folderPath: trail.reverse() };
    } catch {
      return result;
    }
  }

  async function library() {
    const [{ folders, assignments }, docs] = await Promise.all([read(), readIndex()]);
    const ids = new Set(folders.map(f => f.id));
    return { folders, docs: docs.map(doc => {
      const entry = assignments[doc.id];
      const folderId = belongs(entry, doc) && ids.has(entry.folderId) ? entry.folderId : null;
      const { stateId, ...summary } = doc;
      return { ...summary, folderId };
    }) };
  }

  function write(action, change) {
    return updateJsonWithRetry(path, current => {
      const data = state(current);
      change(data);
      validateTree(data.folders);
      ensureSlugs(data.folders);
      return data;
    }, { message: "library: " + action });
  }

  async function assign(docs, folderId) {
    return write("organize documents", ({ folders, assignments }) => {
      if (folderId !== null) lookup(folders, folderId);
      for (const doc of docs) {
        if (folderId === null) delete assignments[doc.id];
        else assignments[doc.id] = assignment(doc, folderId);
      }
    });
  }

  async function change({ action, id, name, parentId, slugs, folderId }) {
    if (action === "assign") {
      if (!Array.isArray(slugs) || !slugs.length || slugs.some(s => typeof s !== "string")) {
        throw new HttpError(400, "INVALID_DOCUMENTS", "Choose at least one document.");
      }
      const index = new Map((await readIndex()).map(d => [d.id, d]));
      const docs = [...new Set(slugs)].map(slug => {
        if (!index.has(slug)) throw new HttpError(404, "NOT_FOUND", "Document not found. Refresh the library.");
        return index.get(slug);
      });
      await assign(docs, folderId);
      return { slugs: docs.map(d => d.id), folderId };
    }
    if (!["create", "rename", "move", "delete"].includes(action)) {
      throw new HttpError(400, "INVALID_ACTION", "Unknown folder action");
    }
    const target = action === "create" ? randomUUID() : id;
    const { folders } = await write(action + " folder", ({ folders, assignments }) => {
      if (action === "create") {
        folders.push({ id: target, name: folderName(name), parentId: parentId ?? null, createdAt: now() });
        return;
      }
      const folder = lookup(folders, target);
      if (action === "rename") {
        folder.name = folderName(name);
        folder.aliases = [...(folder.aliases || []), folder.slug];
        delete folder.slug;
      }
      if (action === "move") folder.parentId = parentId;
      if (action === "delete") {
        for (const child of folders) if (child.parentId === target) child.parentId = folder.parentId;
        for (const [slug, entry] of Object.entries(assignments)) {
          if (entry.folderId === target) delete assignments[slug];
        }
        folders.splice(folders.indexOf(folder), 1);
      }
    });
    return action === "delete" ? { deleted: target } : lookup(folders, target);
  }

  async function validateDestination(id) {
    if (id !== undefined && id !== null) lookup((await read()).folders, id);
  }

  async function placePublished(meta, id, result, includeFolder) {
    if (id === undefined) return includeFolder ? locate(meta, result) : result;
    try {
      const data = await assign([meta], id);
      return locate(meta, { ...result, folderId: id }, data);
    } catch {
      // A snapshot is already live. Retrying publication would create an extra version.
      result.warnings.push("Document published, but folder placement failed. Check the library and retry only the move.");
    }
    return result;
  }

  async function forget(meta) {
    if (!belongs((await read()).assignments[meta.id], meta)) return;
    await write("remove document assignment", ({ assignments }) => {
      if (belongs(assignments[meta.id], meta)) delete assignments[meta.id];
    });
  }

  return { library, change, validateDestination, placePublished, locate, forget };
}
