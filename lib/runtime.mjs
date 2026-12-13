import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createDocService } from "./doc-service.mjs";
import { createGitHubStore } from "./github-store.mjs";
import { HttpError } from "./http.mjs";

function sha256Hex(content) {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

// Dev requests construct separate stores. Serialize local writes per file so the
// SHA check and write stay together within the dev-server process.
const pending = new Map();
async function serialize(file, work) {
  const next = (pending.get(file) || Promise.resolve()).then(work, work);
  pending.set(file, next);
  try {
    return await next;
  } finally {
    if (pending.get(file) === next) pending.delete(file);
  }
}

export function createLocalFsStore(baseDir) {
  const root = path.resolve(baseDir);

  function resolveSafe(filePath) {
    const target = path.resolve(root, filePath);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new HttpError(400, "INVALID_PATH", "Invalid storage path");
    }
    return target;
  }

  async function getFile(filePath) {
    const full = resolveSafe(filePath);
    try {
      const content = await fs.readFile(full, "utf8");
      return { content, sha: sha256Hex(content) };
    } catch (err) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }
  }

  async function getRawFile(filePath) {
    const file = await getFile(filePath);
    return file ? file.content : null;
  }

  async function putFile(filePath, content, { sha } = {}) {
    const full = resolveSafe(filePath);
    const existing = await getFile(filePath);
    if (sha) {
      if (!existing || existing.sha !== sha) {
        throw new HttpError(409, "STORAGE_CONFLICT", `Conflict while writing ${filePath}`);
      }
    } else if (existing) {
      // Mirror GitHub Contents API rejecting creates without sha when the file already exists.
      throw new HttpError(409, "STORAGE_CONFLICT", `File already exists: ${filePath}`);
    }
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, "utf8");
    return { sha: sha256Hex(content) };
  }

  async function deleteFile(filePath, { sha } = {}) {
    const full = resolveSafe(filePath);
    const existing = await getFile(filePath);
    if (!existing) return false;
    if (sha && existing.sha !== sha) {
      throw new HttpError(409, "STORAGE_CONFLICT", `Conflict while deleting ${filePath}`);
    }
    await fs.unlink(full);
    return true;
  }

  return {
    getFile,
    getRawFile,
    putFile: (file, ...args) => serialize(resolveSafe(file), () => putFile(file, ...args)),
    deleteFile: (file, ...args) => serialize(resolveSafe(file), () => deleteFile(file, ...args)),
  };
}

export function resolveGitHubRepo(env = process.env) {
  if (env.GITHUB_REPO && env.GITHUB_REPO.trim()) {
    return env.GITHUB_REPO.trim();
  }
  if (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) {
    return `${env.VERCEL_GIT_REPO_OWNER.trim()}/${env.VERCEL_GIT_REPO_SLUG.trim()}`;
  }
  return "";
}

export function getDocService(env = process.env) {
  const repo = resolveGitHubRepo(env);
  if (env.GITHUB_TOKEN && repo) {
    const store = createGitHubStore({
      token: env.GITHUB_TOKEN,
      repo,
      branch: env.GITHUB_DATA_BRANCH || "data",
    });
    return createDocService(store);
  }
  if (env.LOCAL_DATA_DIR) {
    return createDocService(createLocalFsStore(env.LOCAL_DATA_DIR));
  }
  throw new HttpError(
    500,
    "STORAGE_NOT_CONFIGURED",
    "Storage is not configured (set GITHUB_TOKEN, plus GITHUB_REPO if not auto-detected on Vercel)"
  );
}
