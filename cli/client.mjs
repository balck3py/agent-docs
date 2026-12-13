import { readFileSync } from "node:fs";

export function authoringGuide() {
  return readFileSync(new URL("../public/agent-docs/SKILL.md", import.meta.url), "utf8");
}

export async function apiRequest(baseUrl, token, path, { method = "GET", body } = {}) {
  // Older servers silently ignore unknown PATCH fields and grant full access.
  // Check the metadata contract before attempting any scoped link.
  if (method === "PATCH" && body?.shareVersion != null) {
    const meta = await apiRequest(baseUrl, token, path + "?meta=1");
    if (!Object.hasOwn(meta, "shareVersion")) {
      throw new Error("Upgrade the Agent Docs API before sharing a single version.");
    }
  }
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const res = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(60000),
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
