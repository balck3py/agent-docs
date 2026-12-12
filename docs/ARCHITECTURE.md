# Agent Docs — Technical Architecture & Reference

## 1. System Flow & Security Model

```mermaid
sequenceDiagram
    participant AI as AI Agent
    participant V as Vercel Serverless API
    participant GH as Private GitHub Data Repo
    participant B as Browser

    AI->>V: POST / PUT /api/docs (Bearer AI_TOKEN)
    V->>GH: Write vN.html + meta.json (server-side GITHUB_TOKEN)
    V-->>AI: Return https://<host>/<slug>.html

    B->>V: GET /<slug>.html
    V->>V: Verify owner HttpOnly cookie or ?s=shareKey (else 404)
    V->>GH: Read meta.json (no-store) + vN.html (immutable)
    V-->>B: Render inside sandbox="allow-scripts" iframe
```

- **Credential Isolation**: `GITHUB_TOKEN` resides strictly in Vercel server environment variables and is never sent to client browsers. Fine-Grained PAT creation URL: `https://github.com/settings/personal-access-tokens/new` (scope: target data repo only, `Contents: Read and write`; GitHub does not support programmatic PAT creation via API/CLI/MCP).
- **Public Fork vs. Private Storage**: Because forks of public GitHub repositories remain public, private or enterprise documents should be stored in a separate **Private** GitHub repository (`GITHUB_REPO=<owner>/agent-docs-data`, `GITHUB_DATA_BRANCH=main`).
- **XSS & Origin Isolation**:
  - Viewer shell (`public/_viewer.html`) renders HTML inside `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` without `allow-same-origin`.
  - Raw snapshot endpoint (`GET /api/docs/:id/v/:num`) responds with `Content-Type: text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, and `Cache-Control: private, max-age=31536000, immutable` for owner reads. Requests with a share key use `private, no-store`.
  - Metadata endpoint (`GET /api/docs/:id?meta=1`) responds with `Cache-Control: no-store` so page refreshes reflect updates immediately.
- **Write Ordering**: Snapshots (`docs/<slug>/vN.html`) are committed before `docs/<slug>/meta.json`, followed by `docs/_index.json` with `409` optimistic-lock retry.

---

## 2. Environment Variables

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `GITHUB_TOKEN` | Yes | — | GitHub Fine-Grained PAT with `Contents: Read and write` on the data repository. |
| `OWNER_TOKEN` | Yes | — | Custom browser password used to sign in at `/` or unlock private documents. |
| `AI_TOKEN` | Yes | — | Bearer token required for AI read/write requests to `/api/docs`. |
| `GITHUB_REPO` | No | `VERCEL_GIT_REPO_OWNER/VERCEL_GIT_REPO_SLUG` | `owner/repo` storing `docs/`. Set to a dedicated private repo when code is a public fork. |
| `GITHUB_DATA_BRANCH` | No | `data` | Target branch for document storage (`main` for a dedicated private data repo). |
| `SESSION_SECRET` | No | HMAC-SHA256 derived | Signing secret for `HttpOnly` session cookies; auto-derived from `GITHUB_TOKEN` + `OWNER_TOKEN` if omitted. |

### Single-Repo Orphan `data` Branch Initialization (Alternative to Separate Data Repo)

```bash
git checkout --orphan data && git rm -rf .
mkdir -p docs
printf '{"docs":[]}\n' > docs/_index.json
printf '{"git":{"deploymentEnabled":false}}\n' > vercel.json
git add docs/_index.json vercel.json && git commit -m "chore: initialize data branch"
git push -u origin data && git checkout main
```

 Vercel Ignored Build Step (`exit 1` builds `main`, `exit 0` skips other branches):

```bash
if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
```

### Non-Interactive CLI Deployment Reference (for AI Agents)

```bash
gh repo fork balck3py/agent-docs --clone
gh repo create agent-docs-data --private --add-readme

vercel link --yes
vercel env add GITHUB_TOKEN production --value "<GITHUB_TOKEN>" --sensitive --yes
vercel env add OWNER_TOKEN production --value "<OWNER_TOKEN>" --sensitive --yes
vercel env add AI_TOKEN production --value "<AI_TOKEN>" --sensitive --yes
vercel env add GITHUB_REPO production --value "<OWNER>/agent-docs-data" --yes
vercel env add GITHUB_DATA_BRANCH production --value "main" --yes
vercel --prod --yes
```

---

## 3. REST API & CLI Reference

### HTTP Endpoints

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/auth` | Public (`{ token }`) | Verify `OWNER_TOKEN` and set `HttpOnly` session cookie |
| `DELETE /api/auth` | Public | Clear session cookie |
| `GET /api/docs` | `Bearer AI_TOKEN` or Cookie | List document summaries from `docs/_index.json` |
| `POST /api/docs` | `Bearer AI_TOKEN` or Cookie | Create `v1` (`{ slug, title, content, format?: "html", note?, visibility?: "private"\|"shared" }`) |
| `GET /api/docs/:slug[?v=N]` | Auth or `?s=<shareKey>` | Read metadata + HTML (`?meta=1` returns metadata only) |
| `PUT /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Append `v(N+1)` with `{ content, title?, note?, baseVersion? }` or `{ restoreVersion, baseVersion? }` |
| `PATCH /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Update `{ shareVersion: N or null }`, `{ visibility: "private"\|"shared" }`, `{ rotateShareKey: true }`, or `{ title }` |
| `DELETE /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Delete active document files and index entry |

Slug constraint: `^[a-z0-9]+(-[a-z0-9]+){0,9}$` (1–10 words, max 80 chars, `index` reserved). Max HTML payload: `2 MB`.

### CLI (`cli/agent-docs.mjs`) & Local Dev

```bash
npm test
OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev

node cli/agent-docs.mjs push ./doc.html --slug user-account --title "User Account" --note "v1"
node cli/agent-docs.mjs push ./doc.html --slug user-account --update --note "v2"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs share user-account --v 2      # This snapshot only
node cli/agent-docs.mjs restore user-account --v 1 --base 2
node cli/agent-docs.mjs share user-account --revoke
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

## 4. Workbench API and compatibility

Deploy the new API before updating clients. Older servers ignore unknown fields. Revoke pinned links before downgrading to a version that only understands whole-document sharing.

- PATCH a document with `{"visibility":"shared","shareVersion":2}` for a snapshot link. Use explicit `null` for all revisions, including future changes. Omitting the field preserves an existing scope. For a new link, omission retains legacy full-history behavior. POST accepts a pin to version 1 on shared creation.
- Only one link is active per document. Changing scope rotates the key. Rotating a private document returns 409. Making it private clears its grant. Existing links with no scope remain full-history links.
- The server restricts guest metadata, JSON content and raw reads to the pinned snapshot. The URL's v parameter selects a revision within that permission. For a pin, latest refers to the authorized snapshot. Authenticated owners retain full access.
- PUT with `{"restoreVersion":1,"baseVersion":2}` copies v1 into v3, retaining the document's current title and visibility. An outdated base returns 409. Re-read before submitting new work. A filename collision uses a unique candidate instead of overwriting existing HTML. The metadata SHA determines the winning revision. Interrupted writes can leave unreferenced candidates.
- The local MCP server runs as `node cli/mcp.mjs` using the CLI environment variables. Register it as a stdio server using an absolute script path. It supports listing, creation, reading, history, updates, restore and explicit sharing. Updates and restores require baseVersion. Share keys are omitted from ordinary MCP results. See [workbench design and MCP configuration](ARTIFACT-WORKBENCH.md).
