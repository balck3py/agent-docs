<div align="center">

# Agent Docs

**Give every AI Agent a Claude-Artifacts-like live HTML workspace — private by default, shareable in one click, zero build wait.**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/Runtime_Dependencies-0-0f172a)](#)
[![Frontend](https://img.shields.io/badge/Frontend-~7.4_KB_gzip-2563eb)](#)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md) · [AI Auto-Setup Prompt](./cli/AGENT_PROMPT.md)

<br />

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN&envDescription=Only%203%20required%20variables%20to%20launch%20Agent%20Docs&envLink=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs%23environment-variables)

</div>

---

## Why Agent Docs?

When you ask Claude to design an architecture proposal, diagram, or interactive prototype, you get a clean online HTML page you can keep private or share via link. Most other AI coding agents (Codex, Cursor, Antigravity, Windsurf, custom agents) only leave local files on disk.

**Agent Docs** brings that workflow to **any AI agent** with enterprise-friendly privacy and minimal moving parts:

| Capability | What You Get |
| :--- | :--- |
| **Readable, Stable URLs** | AI summarizes your task into `/user-account.html` (1–10 English words). Refreshing the same URL always loads the latest version. |
| **Zero Build Wait (< 1s)** | AI writes snapshots directly to your GitHub data repo/branch — **no Vercel rebuild**. Refresh immediately to see changes. |
| **Top-Left Version Switcher** | Every update keeps an immutable snapshot (`v1.html`, `v2.html`, ...) with `immutable` caching for instant version switching. |
| **Private by Default + Revocable Share** | Unauthorized visitors get `404`. Share with `/<slug>.html?s=<shareKey>`, and revoke or rotate the link in one click. |
| **Zero Dependencies & Sandboxed** | 0 npm runtime dependencies, ~7.4 KB gzipped vanilla UI, and origin-isolated `<iframe sandbox="allow-scripts">` rendering. |
| **Markdown-Ready Schema** | Built-in `format` field (`"html"` in v1) so automatic `.md` rendering can be added in v2 without migrating data. |

---

## How It Works & Security Model

Why does Vercel need a GitHub token, and how can a web page display your **private** GitHub documents without exposing them?

```mermaid
sequenceDiagram
    participant AI as AI Agent (Local)
    participant V as Vercel Serverless Proxy
    participant GH as Your Private GitHub Repo
    participant B as Your Browser

    AI->>V: POST /api/docs (Bearer AI_TOKEN + HTML)
    V->>GH: Commit v1.html + meta.json (uses server-only GITHUB_TOKEN)
    V-->>AI: Returns https://your-app.vercel.app/user-account.html

    B->>V: Open /user-account.html
    V->>V: Verify Owner Login Cookie (or valid ?s=shareKey)
    alt Unauthorized
        V-->>B: 404 Not Found (hides existence)
    else Authorized
        V->>GH: Fetch meta.json (no-store) + vN.html (immutable)
        V-->>B: Stream HTML -> render in sandbox="allow-scripts" iframe
    end
```

### Plain-English Permission Breakdown
- **`GITHUB_TOKEN` (Why it's needed & why it's safe)**: Vercel acts as a **secure server-side gatekeeper** between browsers and your private GitHub repository. The token stays strictly in Vercel's encrypted server environment — **browsers never see it**. You restrict it to **one single repository** with `Contents: Read and write` only (it cannot touch your other repos, SSH keys, or account settings).
- **`OWNER_TOKEN` (Your own login password)**: Simply **a custom password you pick yourself** (for example `MyDocs2026!`). When you open the website, you type this password once to unlock your dashboard and private documents (`HttpOnly` cookie). You do **not** need a random unreadable string here.
- **`AI_TOKEN` (Key for AI agents)**: A secret Bearer token given to your AI agent so only authorized agents can read/write documents. Nobody who merely has a document URL can edit anything.
- **XSS Isolation**: Rendered HTML runs inside `<iframe sandbox="allow-scripts">` (**without** `allow-same-origin`), and the raw snapshot endpoint serves `text/plain` + `Content-Security-Policy: sandbox` so scripts inside generated HTML can never read your login cookie or call `/api/*`.

---

## Quick Start

Choose **Path A** if you want your AI agent to handle deployment and setup for you, or **Path B** for a 2-minute manual click-through.

> [!IMPORTANT]
> **Public Fork vs. Private Enterprise Documents**: This repository (`balck3py/agent-docs`) is **Public**, and GitHub keeps forks of public repositories public.
> - **For private / enterprise documents (Recommended)**: Store documents in a **separate Private GitHub repository** (e.g. `your-name/agent-docs-data`) and set `GITHUB_REPO=your-name/agent-docs-data` + `GITHUB_DATA_BRANCH=main`. Your code repo can stay a public fork while 100% of your documents stay private!
> - **For non-sensitive personal demos**: You can fork this repo directly and leave `GITHUB_REPO` blank — Vercel auto-detects it.

### Path A: AI Autopilot (Recommended — Almost Zero Clicking)

> [!NOTE]
> **What AI can vs. cannot automate**: With `gh` CLI and `vercel` CLI logged in, your AI agent can automatically fork/create your private data repo, generate `AI_TOKEN`, configure Vercel environment variables, deploy, and write its own read/write rules. The **only** manual step is creating the GitHub Fine-Grained Token in the browser (GitHub blocks programmatic PAT creation for security).

1. Open [GitHub Fine-Grained Token Creation](https://github.com/settings/personal-access-tokens/new) (you'll paste the token to your AI after it creates your private data repo, or create it once you have the repo).
2. Copy the **Full Autopilot Prompt** in [AI Auto-Setup Prompts](#ai-auto-setup-prompts) below and send it to **Claude Code, Cursor, Codex, or Antigravity**.

### Path B: Manual 2-Minute Web Deployment

1. **Fork or Click Deploy**:
   - Click **[Deploy with Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fbalck3py%2Fagent-docs&env=GITHUB_TOKEN,OWNER_TOKEN,AI_TOKEN)** (automatically forks `balck3py/agent-docs` into your GitHub account), **or** [Fork this repo](https://github.com/balck3py/agent-docs/fork) and import it at [vercel.com/new](https://vercel.com/new).
2. *(Recommended for private/enterprise docs)* **Create 1 empty Private repo** at [github.com/new](https://github.com/new) (e.g. `agent-docs-data`, check **Private**, check **Add a README file** so `main` exists).
3. **Create a scoped GitHub Token** at [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new):
   - **Repository access**: Select **Only select repositories** → pick your private data repo (or your forked `agent-docs` repo).
   - **Repository permissions**: Set **Contents** to **Read and write**.
   - Click **Generate token** and copy it.
4. **Fill in Environment Variables on Vercel** (only **3 required**!):
   - `GITHUB_TOKEN`: Paste the token from Step 3.
   - `OWNER_TOKEN`: **Type any password you will remember** (e.g. `MyDocs2026!`) — you will enter this to unlock the web UI.
   - `AI_TOKEN`: Any secret string for AI agents (or generate one with `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`).
   - *(If using a separate private data repo from Step 2)* Also add `GITHUB_REPO=your-name/agent-docs-data` and `GITHUB_DATA_BRANCH=main`.
5. Click **Deploy**! Visit your new URL and sign in with your `OWNER_TOKEN`.

<details>
<summary><strong>Optional: Single-Repo Dual-Branch Setup (if storing docs on the <code>data</code> branch of your own private repo)</strong></summary>

If you imported this repo as a **Private** repository and want code on `main` + documents on an orphan `data` branch:

1. Initialize the `data` branch once (includes `vercel.json` so writes never trigger builds):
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
2. *(Recommended belt-and-suspenders)* In Vercel **Project Settings → Git → Ignored Build Step**, set:
   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
   ```
   *(Vercel convention: `exit 1` proceeds with building `main`, `exit 0` skips builds on `data`.)*

</details>

---

## Environment Variables

Only **3 variables are required**. The remaining 3 have smart automatic defaults:

| Variable | Required | Default / Auto-Detection | Plain-English Purpose |
| :--- | :---: | :--- | :--- |
| `GITHUB_TOKEN` | **Yes** | — | Server-only GitHub Fine-Grained PAT (`Contents: Read & Write` on 1 repo). Lets Vercel read/write your documents on your behalf. |
| `OWNER_TOKEN` | **Yes** | — | **Your custom browser login password** (pick anything memorable, e.g. `MyDocs2026!`). Used when you open `/` or a private `/<slug>.html`. |
| `AI_TOKEN` | **Yes** | — | Bearer token used by AI agents to call `/api/docs`. Prevents anyone with a URL from reading private docs or modifying content. |
| `GITHUB_REPO` | No | Auto-read from Vercel (`VERCEL_GIT_REPO_OWNER/SLUG`) | Target `owner/repo` where docs are stored. **Set this to your Private data repo** (e.g. `you/agent-docs-data`) if your code repo is a public fork. |
| `GITHUB_DATA_BRANCH` | No | `data` | Branch where `docs/` snapshots are saved. Set to `main` if pointing `GITHUB_REPO` to a brand-new dedicated private data repo. |
| `SESSION_SECRET` | No | Auto-derived via HMAC | Secret for signing `HttpOnly` login cookies. Automatically derived from `GITHUB_TOKEN` + `OWNER_TOKEN` when omitted. |

> [!TIP]
> **Enterprise hosting note**: Vercel's free Hobby tier is for personal non-commercial use. For commercial enterprise deployment, use Vercel Pro or self-host the same zero-dependency Node server internally (`scripts/dev-server.mjs`).

---

## Using Agent Docs

### Web UI
- **Dashboard (`/`)**: Unlock with your `OWNER_TOKEN` password → search/filter documents, toggle `Private` / `Shared`, copy or rotate share links, or delete documents.
- **Document Page (`/<slug>.html`)**: Refresh anytime for the latest version; click the **top-left floating pill** to switch across all historical versions (`v1`, `v2`, ...) with timestamps and change notes.

### Local Development & Tests (Zero Config)

```bash
npm test
OWNER_TOKEN=MyDocs2026! AI_TOKEN=dev-ai npm run dev
```

<details>
<summary><strong>CLI & REST API Reference</strong></summary>

Set `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN`:

```bash
# CLI (cli/agent-docs.mjs)
node cli/agent-docs.mjs push ./proposal.html --slug user-account --title "User Account" --note "Initial draft"
node cli/agent-docs.mjs push ./proposal-v2.html --slug user-account --update --note "Add OAuth flow"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs share user-account            # --rotate | --revoke
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `POST /api/docs` | `Bearer AI_TOKEN` | Create `v1` (`{ slug, title, content, note?, visibility? }`) |
| `PUT /api/docs/:slug` | `Bearer AI_TOKEN` | Append `v(N+1)` (keeps `/<slug>.html` unchanged) |
| `GET /api/docs` | `Bearer AI_TOKEN` or Cookie | List all documents |
| `GET /api/docs/:slug[?v=N]` | Auth or `?s=<shareKey>` | Read metadata + HTML (add `?meta=1` for metadata only) |
| `PATCH /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Toggle `visibility`, `{ rotateShareKey: true }`, or rename `title` |
| `DELETE /api/docs/:slug` | `Bearer AI_TOKEN` or Cookie | Remove from active index (Git history preserves audit trail) |

</details>

---

## AI Auto-Setup Prompts

Copy **Prompt 1** if you haven't deployed yet (your AI will deploy via Vercel CLI and configure itself end-to-end), or **Prompt 2** if you already have a deployed URL.

*(Both prompts are also maintained in [cli/AGENT_PROMPT.md](./cli/AGENT_PROMPT.md).)*

### Prompt 1: Full Autopilot (Deploy + Configure Read/Write End-to-End)

````markdown
Help me deploy and configure **Agent Docs** (https://github.com/balck3py/agent-docs) end-to-end so you can publish interactive HTML proposals/diagrams to a private online workspace for me.

### Step 1: Prepare Repo & Secrets (Automate Everything Possible)
1. Check whether `gh` (GitHub CLI) and `vercel` (Vercel CLI, or `npx vercel`) are available and signed in; guide me to log in if either is not authenticated.
2. Ask me ONLY two questions:
   - What custom login password do I want for `OWNER_TOKEN`? (Explain this is simply the password I'll type in my browser to view my private docs — any memorable password works.)
   - Do I want a dedicated **Private** GitHub repo for my documents (recommended for private/enterprise content, e.g. `agent-docs-data`), or store on my fork?
3. Automate repo setup:
   - Fork `balck3py/agent-docs` (if not already cloned locally) and clone it.
   - If using a separate private data repo, run `gh repo create agent-docs-data --private --add-readme` (so `main` branch exists).
4. Give me the direct link **https://github.com/settings/personal-access-tokens/new** and tell me the exact 2 selections needed (Repository access: `Only select repositories` → the data repo name; Permissions → `Contents: Read and write`), then wait for me to paste `GITHUB_TOKEN`. *(GitHub blocks programmatic PAT creation, so this is the single manual click.)*
5. Auto-generate a strong random `AI_TOKEN` locally using Node (`crypto.randomBytes(24).toString('base64url')`).

### Step 2: Deploy to Vercel via CLI
1. Inside the cloned `agent-docs` folder, link and configure Vercel non-interactively:
   - `vercel link --yes`
   - `vercel env add GITHUB_TOKEN production --value "<GITHUB_TOKEN>" --sensitive --yes`
   - `vercel env add OWNER_TOKEN production --value "<OWNER_TOKEN>" --sensitive --yes`
   - `vercel env add AI_TOKEN production --value "<AI_TOKEN>" --sensitive --yes`
   - If using a separate private data repo, also add `GITHUB_REPO` (`<owner>/agent-docs-data`) and `GITHUB_DATA_BRANCH` (`main`).
2. Deploy with `vercel --prod --yes` and capture the live production URL (`AGENT_DOCS_URL`).

### Step 3: Persist Local Config, Agent Rules & Verify
1. Save `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` (the `AI_TOKEN`) into my local user/shell environment (never commit any token to Git).
2. Save the **Permanent Read/Write Rules** below into my AI agent's persistent rules (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules/`, or global user rules), referencing only `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN`.
3. Run a live smoke test: `GET $AGENT_DOCS_URL/api/docs` with `Authorization: Bearer $AGENT_DOCS_TOKEN`, and show me my live URL + remind me my browser login password is the `OWNER_TOKEN` I chose.

### Permanent Read/Write Rules (Persist for Future Sessions)
Whenever I ask for a design, proposal, report, diagram, or interactive HTML deliverable:
- Summarize the topic into a 1–10 word lowercase English kebab-case `slug` (e.g. `user-account`, never `index`).
- Produce a self-contained HTML file (`<= 2 MB`), compatible with `<iframe sandbox="allow-scripts">`.
- Call `$AGENT_DOCS_URL/api/docs` with `Authorization: Bearer $AGENT_DOCS_TOKEN`:
  - Create v1: `POST /api/docs` (`{ slug, title, note, visibility: "private", content }`)
  - Update existing doc (keeps `/<slug>.html` unchanged): read via `GET /api/docs/<slug>` if needed, then `PUT /api/docs/<slug>` (`{ content, note }`)
  - Share / rotate / revoke ONLY when I ask: `PATCH /api/docs/<slug>` (`{ visibility: "shared" | "private" }` or `{ rotateShareKey: true }`)
- Default strictly to `private`. Reply with the fixed URL (`https://<host>/<slug>.html`), version (`vN`), and `shareUrl` (only if shared).
````

<details>
<summary><strong>Prompt 2: Already Deployed — Connect Your AI Only</strong></summary>

````markdown
Configure my **Agent Docs** service so you can publish and iterate live HTML pages for me:
- `AGENT_DOCS_URL`: `<YOUR_DEPLOYED_URL>`
- `AGENT_DOCS_TOKEN`: `<YOUR_AI_TOKEN>`

1. If either field is still a placeholder, ask me for it first.
2. Save `AGENT_DOCS_URL` and `AGENT_DOCS_TOKEN` to my local user environment (never commit tokens to Git).
3. Persist these read/write rules into your agent rules (`CLAUDE.md` / `AGENTS.md` / Cursor rules / global rules) referencing `$AGENT_DOCS_URL` and `$AGENT_DOCS_TOKEN`:
   - Summarize requirements into a 1–10 word lowercase English kebab-case `slug` (e.g. `user-account`, never `index`).
   - Output self-contained HTML (`<= 2 MB`, works inside `<iframe sandbox="allow-scripts">`).
   - Use `Authorization: Bearer $AGENT_DOCS_TOKEN`: `POST /api/docs` for v1 (`visibility: "private"` by default), `GET /api/docs/<slug>` to read back, `PUT /api/docs/<slug>` to append `v(N+1)` keeping `/<slug>.html` stable, `PATCH /api/docs/<slug>` to share/rotate/revoke only when asked.
   - Return the fixed `url`, version `vN`, and `shareUrl` (if shared).
4. Test connectivity now with `GET $AGENT_DOCS_URL/api/docs` and report the result.
````

</details>
