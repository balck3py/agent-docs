# Agent Docs

[English](./README.md) | [中文](./README.zh-CN.md)

**Lightweight, enterprise-safe online HTML document hosting for any AI Agent** — backed by a single **private GitHub repository** and **Vercel** serverless functions, with zero runtime dependencies.

## Why Agent Docs?

Tools like Claude let you inspect generated proposals, diagrams, and interactive prototypes directly as live HTML pages, keeping them private or sharing a link on demand — while most other AI tools only dump raw HTML files locally.

Agent Docs gives **every AI coding agent** (Claude Code, Codex, Cursor, Antigravity, Windsurf, or custom agents) that exact experience with enterprise-grade privacy and minimal overhead:

- **Enterprise-Safe & Zero Public Repos**: All documents live on an orphan `data` branch inside your **private GitHub repository**. Your GitHub PAT never leaves Vercel server environment variables.
- **Zero-Wait Updates & Stable Semantic URLs**: AI summarizes each requirement into a readable 1–10 word URL like `/user-account.html`. Publishing updates writes only to `data` (no Vercel rebuild) — refresh the same URL and see the latest version in **< 1 second**.
- **Top-Left Multi-Version Switcher**: Every update stores an immutable snapshot (`v1.html`, `v2.html`, ...) with `immutable` caching. Switch to any historical version instantly from the floating top-left pill.
- **Private by Default, Revocable Sharing**: Unauthorized requests return `404` (no existence leak). Enable sharing to generate `/<slug>.html?s=<shareKey>`, and revoke or rotate the link in one click.
- **Ultra-Light & Sandboxed**: Zero third-party runtime dependencies, **~7.4 KB gzipped** vanilla frontend, and origin-isolated `<iframe sandbox="allow-scripts">` rendering so interactive HTML can never touch your session cookies or APIs.
- **Future-Ready for Markdown**: Schema reserves a `format` field (`"html"` in v1) so Markdown (`.md`) rendering can be added cleanly in v2 without migrating existing snapshots.

## Architecture at a Glance

```text
AI Agent (Bearer AI_TOKEN) ──▶ Vercel API (/api/docs) ──▶ Private GitHub Repo (`data` branch)
                                                            └── docs/<slug>/
Browser (/<slug>.html)     ──▶ Vercel Auth & Proxy                ├── meta.json
                               └── Sandboxed iframe               ├── v1.html
                                   + Top-left version pill        └── v2.html (immutable)
```

---

## Fastest Deployment (3 Minutes)

### Step 1: Push to a Private GitHub Repo & Initialize the `data` Branch

Create a **Private** repository on GitHub, push `main`, then create the orphan `data` branch once (including a `vercel.json` that disables Vercel builds on `data`):

```bash
git checkout --orphan data
git rm -rf .
mkdir -p docs
printf '{"docs":[]}\n' > docs/_index.json
printf '{"git":{"deploymentEnabled":false}}\n' > vercel.json
git add docs/_index.json vercel.json
git commit -m "chore: initialize data branch"
git push -u origin data
git checkout main
```

### Step 2: Create Tokens

1. **GitHub Fine-Grained PAT** (`GITHUB_TOKEN`):
   - Go to GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
   - Restrict repository access to **Only select repositories → your private `agent-docs` repo**.
   - Grant **Repository permissions → Contents: Read and write** (no other permissions needed).
2. **Generate 3 random app secrets** with one local command:

```bash
node -e "const c=require('crypto'); console.log('AI_TOKEN=' + c.randomBytes(24).toString('base64url')); console.log('OWNER_TOKEN=' + c.randomBytes(18).toString('base64url')); console.log('SESSION_SECRET=' + c.randomBytes(32).toString('hex'));"
```

### Step 3: Deploy on Vercel

1. In Vercel, click **Add New → Project** and import your private `agent-docs` repository (Production Branch: `main`).
2. Add these **6 Server Environment Variables** (never expose them to client code):

| Variable | Example / Description |
| :--- | :--- |
| `GITHUB_TOKEN` | Fine-Grained PAT scoped only to this repo (`Contents: Read & Write`) |
| `GITHUB_REPO` | `your-org-or-user/agent-docs` |
| `GITHUB_DATA_BRANCH` | `data` |
| `AI_TOKEN` | Bearer token used by AI agents to read/write documents |
| `OWNER_TOKEN` | Passphrase used in the browser to unlock your dashboard & private docs |
| `SESSION_SECRET` | 32-byte random hex string for signing `HttpOnly` session cookies |

3. *(Recommended belt-and-suspenders)* In Vercel **Project Settings → Git → Ignored Build Step**, paste:
   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
   ```
   *(In Vercel, `exit 1` proceeds with building `main`, and `exit 0` skips builds on `data`.)*
4. Click **Deploy**. Your service is live!

> **Enterprise note**: Vercel's free Hobby plan is for personal non-commercial use. For commercial enterprise production, use Vercel Pro or self-host the same zero-dependency Node handlers internally (see `scripts/dev-server.mjs`).

---

## Usage

### 1. Human Web UI
- **Dashboard (`/`)**: Enter `OWNER_TOKEN` once to sign in (`HttpOnly` cookie). Browse, filter by title/slug, toggle `Private` / `Shared`, copy or rotate share links, and delete documents.
- **Document Viewer (`/<slug>.html`)**:
  - Refreshing `/<slug>.html` always fetches the latest version in < 1s.
  - Click the **top-left floating pill** to view and instantly switch between all historical versions (`v1`, `v2`, ...) with timestamps and change notes.
  - Share securely via `/<slug>.html?s=<shareKey>`; revoking or rotating invalidates old links immediately.

### 2. Local Preview & Tests (Zero Config)

```bash
# Run unit + E2E test suite
npm test

# Start local dev server backed by .local-data/
OWNER_TOKEN=dev-owner AI_TOKEN=dev-ai SESSION_SECRET=dev-secret-change-me npm run dev
```

### 3. CLI & REST API (For AI Agents)

Set two environment variables:

```bash
export AGENT_DOCS_URL="https://your-app.vercel.app"
export AGENT_DOCS_TOKEN="<your-AI_TOKEN>"
```

**Zero-dependency CLI** (`cli/agent-docs.mjs`):

```bash
# Create v1 (semantic kebab-case slug, 1-10 words)
node cli/agent-docs.mjs push ./proposal.html --slug user-account --title "User Account Design" --note "Initial draft"

# Append v2 (keeps /user-account.html unchanged)
node cli/agent-docs.mjs push ./proposal-v2.html --slug user-account --update --note "Add OAuth sequence diagram"

# Read latest or specific version back for iteration
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs pull user-account --v 1 --raw

# List, share, rotate, revoke, delete
node cli/agent-docs.mjs list
node cli/agent-docs.mjs share user-account
node cli/agent-docs.mjs share user-account --rotate
node cli/agent-docs.mjs share user-account --revoke
node cli/agent-docs.mjs delete user-account
```

**REST API** (all write/list endpoints require `Authorization: Bearer <AI_TOKEN>`):

| Method & Endpoint | Purpose |
| :--- | :--- |
| `POST /api/docs` | Create `v1` (`{ slug, title, content, note?, visibility? }`) → returns `{ id, version, url, shareUrl }` |
| `PUT /api/docs/:slug` | Publish `v(N+1)` (`{ content, title?, note? }`) → keeps `/<slug>.html` unchanged |
| `GET /api/docs` | List all documents |
| `GET /api/docs/:slug[?v=N]` | Read metadata + raw HTML content (add `?meta=1` for metadata only) |
| `PATCH /api/docs/:slug` | Toggle `visibility` (`"private"` / `"shared"`), `{ rotateShareKey: true }`, or rename `title` |
| `DELETE /api/docs/:slug` | Remove from active index (private Git history retains audit trail) |

---

## Copy-Paste Prompt to Auto-Configure Your AI Agent

Replace `<YOUR_AGENT_DOCS_URL>` and `<YOUR_AI_TOKEN>` below (or leave them blank so the AI asks you), then paste the entire prompt into **Claude Code, Cursor, Codex, Antigravity**, or any other AI coding agent. It will configure itself and verify read/write access automatically.

*(Also saved standalone at [cli/AGENT_PROMPT.md](./cli/AGENT_PROMPT.md).)*

````markdown
You are going to configure and use my **Agent Docs** service so that whenever I ask you to design a proposal, architecture, report, interactive diagram, or prototype, you can publish it as a live online HTML page with version history.

### My Service Config
- `AGENT_DOCS_URL`: `<YOUR_AGENT_DOCS_URL>` (e.g. `https://your-app.vercel.app`)
- `AGENT_DOCS_TOKEN`: `<YOUR_AI_TOKEN>`

### Part 1: One-Time Auto-Setup (Run Now)
1. If either value above is still a placeholder, ask me for the real URL and `AI_TOKEN` first.
2. Persist `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` into my local user/shell environment (e.g. `~/.bashrc`, `~/.zshrc`, Windows User Env, or a gitignored local `.env`). **Security rule: NEVER commit tokens to any Git repository, source code, or public markdown file.**
3. Save the **Part 2 Operating Rules** below into my AI agent's persistent instructions/rules/skill for this tool (e.g. `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, or my global user rules) — **without** embedding the raw token value in any Git-tracked rule file (reference `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN` instead).
4. Run a read-only connectivity check right now:
   `GET $AGENT_DOCS_URL/api/docs` with header `Authorization: Bearer $AGENT_DOCS_TOKEN`.
   Report whether authentication succeeded and how many existing documents are stored.

### Part 2: Permanent Read/Write Rules (Persist for Future Sessions)
Whenever I ask you to output a design, proposal, report, diagram, or interactive HTML deliverable:
1. **Semantic Slug**: Summarize the requirement into a lowercase English kebab-case `slug` of **1–10 words** (`^[a-z0-9]+(-[a-z0-9]+){0,9}$`, max 80 chars, never `index`), e.g. `user-account`, `oauth-login-flow`.
2. **Self-Contained HTML**: Produce a clean, responsive, single-file HTML document (`<= 2 MB`, inline CSS/JS or safe CDN assets). Remember it renders inside `<iframe sandbox="allow-scripts">` (no parent cookies/storage access).
3. **API Operations** (always send `Authorization: Bearer $AGENT_DOCS_TOKEN` and `Content-Type: application/json`):
   - **List existing docs**: `GET $AGENT_DOCS_URL/api/docs`
   - **Create v1**: `POST $AGENT_DOCS_URL/api/docs` with `{ "slug": "<slug>", "title": "<Title>", "note": "<Short summary>", "visibility": "private", "content": "<full HTML>" }`
   - **Iterate / Update existing doc** (keeps `/<slug>.html` unchanged and appends `v(N+1)`):
     1) Read current HTML first if needed: `GET $AGENT_DOCS_URL/api/docs/<slug>` (optional `?v=<num>`)
     2) Publish new version: `PUT $AGENT_DOCS_URL/api/docs/<slug>` with `{ "content": "<updated HTML>", "note": "<What changed>" }`
   - **Share / Rotate / Revoke** (ONLY when I explicitly ask):
     `PATCH $AGENT_DOCS_URL/api/docs/<slug>` with `{ "visibility": "shared" }`, `{ "rotateShareKey": true }`, or `{ "visibility": "private" }`.
   - *(If `cli/agent-docs.mjs` is available locally, you may equivalently use `node cli/agent-docs.mjs push/pull/list/share`.)*
4. **Safety & Output**:
   - Always default to `visibility: "private"` unless I explicitly ask to share.
   - If `POST` returns `409 Conflict`, do not overwrite blindly — check whether to append a new version via `PUT` or pick a more specific slug.
   - After publishing, reply with the fixed `url` (`https://<host>/<slug>.html`), version number (`vN`), and `shareUrl` (only if shared).
````
