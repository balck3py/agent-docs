import { HttpError } from "./http.mjs";

const GITHUB_API_BASE = "https://api.github.com";

function encodeRepoPath(filePath) {
  return filePath
    .split("/")
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export function createGitHubStore({ token, repo, branch = "data", fetchImpl = fetch } = {}) {
  if (!token) throw new Error("GITHUB_TOKEN is required");
  if (!repo || !/^[^/]+\/[^/]+$/.test(repo)) {
    throw new Error("GITHUB_REPO must be in 'owner/repo' format");
  }

  const baseHeaders = {
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "agent-docs",
  };

  async function request(url, { method = "GET", headers = {}, body } = {}) {
    return fetchImpl(url, {
      method,
      headers: { ...baseHeaders, ...headers },
      body,
      cache: "no-store",
    });
  }

  async function failUpstream(code, action, res) {
    const detail = await res.text().catch(() => "");
    console.error(`[github-store] ${action} failed (${res.status}): ${detail.slice(0, 200)}`);
    throw new HttpError(502, code, "Upstream storage request failed");
  }

  async function getFile(filePath) {
    const url = `${GITHUB_API_BASE}/repos/${repo}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(branch)}`;
    const res = await request(url, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) await failUpstream("STORAGE_READ_FAILED", `GET ${filePath}`, res);

    const data = await res.json();
    let content;
    if (typeof data.content === "string" && data.encoding === "base64" && data.content.length > 0) {
      content = Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
    } else {
      // GitHub Contents JSON omits inline content for files > 1 MB; fetch raw bytes directly.
      content = await getRawFile(filePath);
      if (content === null) return null;
    }
    return { content, sha: data.sha };
  }

  async function getRawFile(filePath) {
    const url = `${GITHUB_API_BASE}/repos/${repo}/contents/${encodeRepoPath(filePath)}?ref=${encodeURIComponent(branch)}`;
    const res = await request(url, {
      headers: { Accept: "application/vnd.github.raw+json" },
    });
    if (res.status === 404) return null;
    if (!res.ok) await failUpstream("STORAGE_READ_FAILED", `GET raw ${filePath}`, res);
    return await res.text();
  }

  async function putFile(filePath, content, { message, sha } = {}) {
    const url = `${GITHUB_API_BASE}/repos/${repo}/contents/${encodeRepoPath(filePath)}`;
    const payload = {
      message: message || `Update ${filePath}`,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch,
    };
    if (sha) payload.sha = sha;

    const res = await request(url, {
      method: "PUT",
      headers: {
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    // GitHub returns 422 when creating a path that already exists without supplying sha.
    if (res.status === 409 || (res.status === 422 && !sha)) {
      throw new HttpError(409, "STORAGE_CONFLICT", `Conflict while writing ${filePath}`);
    }
    if (!res.ok) await failUpstream("STORAGE_WRITE_FAILED", `PUT ${filePath}`, res);
    const data = await res.json();
    return { sha: data?.content?.sha || null };
  }

  async function deleteFile(filePath, { message, sha } = {}) {
    let targetSha = sha;
    if (!targetSha) {
      const existing = await getFile(filePath);
      if (!existing) return false;
      targetSha = existing.sha;
    }
    const url = `${GITHUB_API_BASE}/repos/${repo}/contents/${encodeRepoPath(filePath)}`;
    const res = await request(url, {
      method: "DELETE",
      headers: {
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: message || `Delete ${filePath}`,
        sha: targetSha,
        branch,
      }),
    });
    if (res.status === 404) return false;
    if (res.status === 409) {
      throw new HttpError(409, "STORAGE_CONFLICT", `Conflict while deleting ${filePath}`);
    }
    if (!res.ok) await failUpstream("STORAGE_DELETE_FAILED", `DELETE ${filePath}`, res);
    return true;
  }

  return {
    getFile,
    getRawFile,
    putFile,
    deleteFile,
  };
}
