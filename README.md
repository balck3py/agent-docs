<div align="center">

# Agent Docs

Online HTML document hosting and versioned preview service for AI agents, backed by GitHub and Vercel.

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Dependencies-0-0f172a)](#)
[![Frontend](https://img.shields.io/badge/Frontend-7.4_KB_gzip-2563eb)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [AI Prompts](./cli/AGENT_PROMPT.md)

</div>

---

## 1. Overview

Agent Docs hosts AI-generated HTML deliverables (architecture proposals, diagrams, reports, interactive prototypes) as live web pages with access control and snapshot history.

- **Semantic URLs**: Documents are served at `/<slug>.html` (1–10 lowercase English kebab-case words, e.g. `/user-account.html`). The URL stays constant across updates.
- **Immediate Updates**: Document writes go directly to a GitHub repository branch via the GitHub Contents API without triggering Vercel rebuilds. Refreshing the page loads the latest version immediately.
- **Version History**: Each update stores an immutable snapshot (`v1.html`, `v2.html`, ...) with `immutable` cache headers. A floating selector in the top-left corner switches between versions.
- **Access Control**: Documents default to `private` (requires an `HttpOnly` owner session cookie; unauthorized requests return `404`). Sharing generates `/<slug>.html?s=<shareKey>`, which can be rotated or revoked at any time.
- **Sandboxed Rendering**: Zero npm runtime dependencies. Untrusted or AI-generated HTML executes inside `<iframe sandbox="allow-scripts">` (without `allow-same-origin`), isolated from application cookies and APIs.

```mermaid
sequenceDiagram
    participant AI as AI Agent
    participant V as Vercel Serverless API
    participant GH as Private GitHub Repo
    participant B as Browser

    AI->>V: POST / PUT /api/docs (Bearer AI_TOKEN)
    V->>GH: Write vN.html + meta.json (server-side GITHUB_TOKEN)
    V-->>AI: Return https://<host>/<slug>.html

    B->>V: GET /<slug>.html
    V->>V: Verify owner cookie or ?s=shareKey (else 404)
    V->>GH: Read meta.json (no-store) + vN.html (immutable)
    V-->>B: Render inside sandbox="allow-scripts" iframe
```

**Security model**: `GITHUB_TOKEN` resides exclusively in Vercel server environment variables and is never exposed to browsers. Vercel validates the caller's session cookie or share key before reading private repository contents on the user's behalf.

---

## 2. Deployment

> [!NOTE]
> Forks of a public GitHub repository remain public. To keep documents private, store data in a separate **Private** repository (e.g. `<owner>/agent-docs-data`) and set `GITHUB_REPO=<owner>/agent-docs-data` and `GITHUB_DATA_BRANCH=main`.

### 2.1 AI-Assisted Deployment

Send the following prompt to an AI coding agent (Claude Code, Cursor, Codex, Antigravity, etc.). The agent will inspect the repository, prompt for required inputs, and complete deployment via `gh` and `vercel` CLIs.

```text
Deploy https://github.com/balck3py/agent-docs to my Vercel account using `gh` and `vercel` CLI:
1. Fork/clone the repo, and create a separate private GitHub repo `agent-docs-data` (branch `main`) for document storage.
2. Ask me for my desired browser login password (`OWNER_TOKEN`), and guide me to https://github.com/settings/personal-access-tokens/new to create a Fine-Grained PAT (`GITHUB_TOKEN`) scoped only to `agent-docs-data` with `Contents: Read and write`.
3. Generate a random `AI_TOKEN`, set `GITHUB_TOKEN`, `OWNER_TOKEN`, `AI_TOKEN`, `GITHUB_REPO`, and `GITHUB_DATA_BRANCH=main` in Vercel production env, deploy to production, and return the live URL and `AI_TOKEN`.
```

*(Note: GitHub does not allow programmatic creation of Personal Access Tokens via API/CLI/MCP; generating `GITHUB_TOKEN` requires one manual step in the browser.)*

### 2.2 Manual Deployment

1. **Import Code**: Click [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN), or [fork this repository](https://github.com/balck3py/agent-docs/fork) and import it at [vercel.com/new](https://vercel.com/new).
2. **Create Private Data Repo** *(recommended)*: Create an empty **Private** repository at [github.com/new](https://github.com/new) (e.g. `agent-docs-data`, initialized with a README so `main` exists).
3. **Create GitHub Token**: Open [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new), select **Only select repositories** → your data repository, set **Repository permissions → Contents** to **Read and write**, and generate the token.
4. **Set Vercel Environment Variables** and deploy:

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `GITHUB_TOKEN` | Yes | — | Fine-Grained PAT with `Contents: Read & Write` on the target data repository. |
| `OWNER_TOKEN` | Yes | — | Custom password entered in the browser to unlock the dashboard and private pages. |
| `AI_TOKEN` | Yes | — | Bearer token used by AI agents to call `/api/docs`. |
| `GITHUB_REPO` | No | Current Vercel Git repo | `owner/repo` used for document storage. Set to your private data repo if code is a public fork. |
| `GITHUB_DATA_BRANCH` | No | `data` | Branch used for document snapshots (`main` when using a dedicated data repo). |
| `SESSION_SECRET` | No | Auto-derived HMAC | Cookie signing secret; automatically derived from `GITHUB_TOKEN` + `OWNER_TOKEN` if omitted. |

<details>
<summary>Single private repository mode (code on <code>main</code>, data on orphan <code>data</code> branch)</summary>

```bash
git checkout --orphan data && git rm -rf .
mkdir -p docs
printf '{"docs":[]}\n' > docs/_index.json
printf '{"git":{"deploymentEnabled":false}}\n' > vercel.json
git add docs/_index.json vercel.json && git commit -m "chore: initialize data branch"
git push -u origin data && git checkout main
```

Optional Vercel **Ignored Build Step**: `if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi`

</details>

---

## 3. Usage

### 3.1 Configure AI for Document Maintenance

After deployment, send this prompt to your AI agent so it can publish and update HTML documents across future tasks:

```text
Connect to my Agent Docs service and persist the workflow into your local environment and agent rules (never commit tokens to Git):
- AGENT_DOCS_URL: <YOUR_DEPLOYED_URL>
- AGENT_DOCS_TOKEN: <YOUR_AI_TOKEN>

Verify access with `GET $AGENT_DOCS_URL/api/docs` (`Authorization: Bearer $AGENT_DOCS_TOKEN`).
For future HTML proposals, diagrams, or prototypes:
1. Summarize the topic as a 1-10 word lowercase English kebab-case `slug` (not `index`).
2. Publish v1 via `POST /api/docs` with `{ slug, title, note, visibility: "private", content }` (single-file HTML <= 2 MB, compatible with `<iframe sandbox="allow-scripts">`).
3. Update existing docs via `GET /api/docs/<slug>` then `PUT /api/docs/<slug>` (`{ content, note }`) so `/<slug>.html` stays unchanged.
4. Only toggle sharing via `PATCH /api/docs/<slug>` (`{ visibility: "shared" | "private" }` or `{ rotateShareKey: true }`) when explicitly requested. Return the document URL and version number.
```

### 3.2 Web Interface

- **Dashboard (`/`)**: Sign in with `OWNER_TOKEN` to list, filter, share, rotate links, revoke access, or delete documents.
- **Viewer (`/<slug>.html`)**: Displays the latest version on refresh. Use the top-left pill to switch historical versions (`?v=N`) or manage sharing (`?s=<shareKey>`).

### 3.3 CLI, REST API & Local Development

```bash
# Local development & tests
npm test
OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev

# Zero-dependency CLI (uses AGENT_DOCS_URL and AGENT_DOCS_TOKEN)
node cli/agent-docs.mjs push ./doc.html --slug user-account --title "User Account" --note "v1"
node cli/agent-docs.mjs push ./doc.html --slug user-account --update --note "v2"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs share user-account            # --rotate | --revoke
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

| Endpoint | Auth | Purpose |
| :--- | :--- | :--- |
| `POST /api/docs` | `Bearer AI_TOKEN` | Create `v1` (`{ slug, title, content, note?, visibility? }`) |
| `PUT /api/docs/:slug` | `Bearer AI_TOKEN` | Append `v(N+1)` snapshot |
| `GET /api/docs` | `Bearer AI_TOKEN` or Cookie | List documents |
| `GET /api/docs/:slug[?v=N]` | Auth or `?s=<shareKey>` | Read metadata and HTML (`?meta=1` for metadata only) |
| `PATCH /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Update `visibility`, `rotateShareKey`, or `title` |
| `DELETE /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Remove document from active index |
