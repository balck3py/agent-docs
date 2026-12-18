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
    V->>V: Check access to the requested document and version
    V->>GH: Read meta.json (no-store) + vN.html (immutable)
    V-->>B: Render inside sandbox="allow-scripts" iframe
```

- **Credential Isolation**: `GITHUB_TOKEN` resides strictly in Vercel server environment variables and is never sent to client browsers. Fine-Grained PAT creation URL: `https://github.com/settings/personal-access-tokens/new` (scope: target data repo only, `Contents: Read and write`; GitHub does not support programmatic PAT creation via API/CLI/MCP).
- **Public Fork vs. Private Storage**: Because forks of public GitHub repositories remain public, private or enterprise documents should be stored in a separate **Private** GitHub repository (`GITHUB_REPO=<owner>/agent-docs-data`, `GITHUB_DATA_BRANCH=main`).
- **XSS & Origin Isolation**:
  - Viewer shell (`public/_viewer.html`) renders HTML inside `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` without `allow-same-origin`.
  - Raw snapshot endpoint (`GET /api/docs/:id/v/:num`) responds with `Content-Type: text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, and `Cache-Control: private, max-age=31536000, immutable` for owner reads. Requests with a share key or scoped credentials use `private, no-store`.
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
| `GITHUB_DATA_BRANCH` | No | `data` | Target branch for document storage. Check the actual branch name in the data repository. |
| `DOCS_READ_ONLY` | No | Disabled | Set to `1` when previewing live data. The document API permits GET only, including for owners and agents. Existing links remain readable. |
| `SESSION_SECRET` | No | HMAC-SHA256 derived | Signing secret for `HttpOnly` session cookies; auto-derived from `GITHUB_TOKEN` + `OWNER_TOKEN` if omitted. |
| `DOC_ACCESS_JSON` | No | Disabled | Scoped grants for team members and agents. See below. |
| `EDIT_API_URL`, `EDIT_API_KEY`, `EDIT_MODEL` | No | Disabled | Server-side HTTPS Chat Completions endpoint, key and model. |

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
| `POST /api/auth` | Public (`{ token }`) | Verify owner or member token and set `HttpOnly` session cookie |
| `DELETE /api/auth` | Public | Clear session cookie |
| `GET /api/docs` | Admin or member | List document summaries from `docs/_index.json` |
| `POST /api/docs` | Admin or editor | Create `v1` (`{ slug, title, content, format?: "html" or "md" or "svg", note?, visibility?: "private"\|"shared" }`) |
| `GET /api/docs/:slug[?v=N]` | Auth or `?s=<shareKey>` | Read metadata + source (`?meta=1` returns metadata only) |
| `PUT /api/docs/:slug` | Admin or editor | Append `v(N+1)` with `{ content, title?, note?, baseVersion? }` or `{ restoreVersion, baseVersion? }` |
| `PATCH /api/docs/:slug` | Admin | Update `{ shareVersion: N or null }`, `{ visibility: "private"\|"shared" }`, `{ rotateShareKey: true }`, or `{ title }` |
| `DELETE /api/docs/:slug` | Admin | Delete active document files and index entry |
| `GET /api/docs/:slug/v/:num` | Auth or valid share | Plain text source subject to the same version checks |
| `GET / PUT /api/docs/:slug?state=1` | Admin or editor | Read or replace application data using `{revision, data}` |
| `POST /api/docs/:slug?suggest=1` | Owner session | Propose changes with `{instruction, content, format}` and the `X-Agent-Docs: edit` header |

Slug constraint: `^[a-z0-9]+(-[a-z0-9]+){0,9}$` (1–10 words, max 80 chars, `index` reserved). Max source payload: `2 MB`.

### Agent authoring

Use [SKILL.md](../public/agent-docs/SKILL.md) as the shared authoring guide. Fetch it at `GET /agent-docs/SKILL.md`, use MCP initialization instructions or run `node cli/agent-docs.mjs guide`. The offline `check <file>` command and create/update responses expose advisory `warnings` for common static layout and theme issues. Warnings do not change snapshots or block publication.

### CLI (`cli/agent-docs.mjs`) & Local Dev

```bash
npm ci
npm test
OWNER_TOKEN=dev-pass AI_TOKEN=dev-ai npm run dev

node cli/agent-docs.mjs push ./doc.html --slug user-account --title "User Account" --note "Describe the account flow"
node cli/agent-docs.mjs pull user-account
node cli/agent-docs.mjs push ./doc.html --slug user-account --update --base 1 --note "Add account recovery steps"
node cli/agent-docs.mjs pull user-account --raw
node cli/agent-docs.mjs links user-account --create --v 2 --expires "$EXPIRES_AT"
node cli/agent-docs.mjs restore user-account --v 1 --base 2
node cli/agent-docs.mjs push ./plan.md --slug plan --format md
node cli/agent-docs.mjs links plan --create --v 1 --label "Review" --expires "$EXPIRES_AT"
node cli/agent-docs.mjs links plan                    # Lists all URLs. Keep output private.
node cli/agent-docs.mjs links plan --rotate "$LINK_ID"
node cli/agent-docs.mjs links plan --revoke "$LINK_ID"
node cli/agent-docs.mjs share user-account --revoke    # Revokes ALL links for user-account
node cli/agent-docs.mjs list
node cli/agent-docs.mjs delete user-account
```

## 4. Workbench API and compatibility

Deploy the new API before updating clients. Older servers ignore unknown fields. Revoke pinned links before downgrading to a version that only understands whole-document sharing.

- PATCH a document with `{"visibility":"shared","shareVersion":2}` for a snapshot link. Use explicit `null` for all revisions, including future changes. Omitting the field preserves an existing scope. For a new link, omission retains legacy full-history behavior. POST accepts a pin to version 1 on shared creation.
- The legacy share fields refer to the default link. Changing its scope rotates that key. A private visibility PATCH revokes **all** links. To grant separate access, PATCH `{"link":{"action":"create","version":2,"label":"Review","expiresAt":"2099-01-01T00:00:00Z"}}`. Pass an explicit null version for all history. Omitting expiresAt creates a permanent link. The browser defaults to seven days. Use a future ISO timestamp for EXPIRES_AT in the CLI. Each document can retain 50 links including expired entries.
- The admin response includes `links`. The new link is the final entry. Forward only its URL. PATCH `{"link":{"action":"revoke","id":"<link id>"}}` to remove it or use `rotate` to change its key without changing its scope or expiry. Expired and revoked links return 404. A saved copy remains accessible to its recipient.
- The server restricts guest metadata, JSON content and raw reads to the pinned snapshot. The URL's v parameter selects a revision within that permission. For a pin, latest refers to the authorized snapshot. Authenticated owners retain full access.
- PUT with `{"restoreVersion":1,"baseVersion":2}` copies v1 into v3, retaining the document's current title and visibility. An outdated base returns 409. Re-read before submitting new work. A filename collision uses a unique candidate instead of overwriting existing HTML. The metadata SHA determines the winning revision. Interrupted writes can leave unreferenced candidates.
- The local MCP server runs as `node cli/mcp.mjs` using the CLI environment variables. Register it as a stdio server using an absolute script path. It supports listing, creation, reading, history, updates, restore and explicit sharing. Updates and restores require baseVersion. Share keys are omitted from ordinary MCP results. See [workbench design and MCP configuration](ARTIFACT-WORKBENCH.md).

## 5. Scoped access

The owner session and legacy AI_TOKEN are administrators. Give each additional agent or user a unique, high-entropy random token. Keep the raw token in their password manager or MCP client environment. To derive a digest locally without placing the token on the command line, run the following in Bash.

```bash
read -rs -p 'Access token: ' token
printf '%s' "$token" | openssl dgst -sha256
unset token
```

Set DOC_ACCESS_JSON to an array of grants using the 64 lowercase hexadecimal digits of each digest.

```json
[{"sha256":"<digest>","role":"editor","documents":["design-*","roadmap"]}]
```

A reader can list and view matching documents and history. An editor can also create private documents with matching slugs, append revisions, restore versions and access shared app data. Only administrators manage sharing or deletion. A prefix includes the hyphen, so design-* matches design-plan but excludes designer. Grants apply to future documents with matching slugs. Invalid entries grant no access. Use a bearer token or sign in with the same token for a 12-hour session. Removing the grant invalidates both on subsequent requests once configuration is deployed.

## 6. Reading, exports and application data

- Agents publish revisions using the existing interfaces. The viewer loads the selected snapshot in an opaque sandbox. The toolbar starts hidden. The top-right panel buttons show or hide it without changing the browser window state.
- The leading icon links to the local Library root for owners and members. It uses a bundled copy of `agent-docs-landing/public/favicon.svg` so nested reader URLs work without requests to the marketing site. Folder links remain inline beside the title.
- Layout controls use 50vw, 65vw, 75vw or 100vw for Narrow, Default, Wide and Fill respectively. The frame stays mounted when width changes. Desktop defaults to Wide and phones to Fill. Local preferences store widths separately and remember toolbar visibility. Up to 100 local reading positions are keyed by slug, creation timestamp and revision.
- A single GET returns metadata and source on first load. A visible tab checks `?meta=1&check=1` on focus, on becoming visible and every 90 seconds. The check returns only the authorized latest number and creation timestamp. Pinned guests skip checks. A new version is loaded only when requested.
- The outer page owns vertical scrolling. A sticky sandbox keeps its viewport height for fixed controls and viewport-relative styles. The preview reports its content height and anchor jumps, and follows the host scroll position. Messages are limited to the current frame and revision. The script is added only to the transient preview.
- Appearance is stored under `ad:theme` on the host. System, Light and Dark resolve to one of two colors before rendering. A change updates open tabs and sends only `{type: "agent-docs:theme", theme: "light" | "dark"}` to each active adaptive frame. Opaque origins require a wildcard target. The receiver checks the parent window, message type and value. It sets the root data-theme attribute and emits `agent-docs:themechange` with `detail.theme` on the frame window. The live frame stays mounted. Script-free thumbnails refresh from local markup.
- The host and adaptive documents share [the palette](../public/_palette.js). For HTML, put `<meta name="agent-docs-theme" content="adaptive">` in the first 64 KiB of the head before scripts and styles. Detection is a bounded text check, never a security boundary. Unrecognized declarations, missing tags and `original` keep a white backing across the reader. Markdown uses the palette automatically. SVG images can use an internal dark scheme media query. Fixed art keeps its original colors.
- HTML exports use the selected revision. Adaptive downloads embed the palette and follow the local system when opened standalone. Adaptive printing starts in light mode. Original HTML downloads are unchanged. For Markdown and SVG the download includes the HTML wrapper. The CLI can retrieve the original source. Downloaded files execute outside the preview sandbox when opened locally.
- PDF uses the browser's **Save as PDF** print destination. A temporary frame loads the selected snapshot with scripts and modals allowed, without same-origin access. This lets the browser paginate the whole document without the toolbar. The page runs again for printing, so changes made only to interactive controls in the viewer will not persist. Page-specific print styles and browser support apply.
- The optional owner suggestion API is independent of the viewer. No provider is contacted when viewing or downloading documents.
- Each document keeps its original format and viewer URL. Markdown supports headings, lists, quotes, code, bold and HTTP(S) links. Raw HTML stays literal. SVG previews use an image data URL. After modifying the theme bridge or templates run `node scripts/template-csp.mjs` to refresh the dashboard script hashes. The test suite checks for drift.
- The latest HTML snapshot can opt in via `data-agent-state` as in [the checklist](../public/templates/launch-checklist.html). The data controls are in version history. On **Save data** the host sends `agent-docs:save` and expects JSON-compatible data on the transferred port. On **Load data** the host sends `agent-docs:load` with the saved data. The host ignores unsolicited storage requests. Only load data into trusted apps.
- The state file is shared by authorized editors, separate from snapshot history and limited to 64 KiB including the revision envelope. A stale revision returns 409. Restoring source does not restore app data. Private copies start empty. Git history retains earlier writes, including deleted files and past links. Use private storage and avoid secrets or high-frequency writes.

### Library folders

Owners and administrator AI clients can use `GET /api/folders` to read `{ folders, docs, readOnly }`. Each folder has a stable `id`, a `name`, a globally unique `slug`, a nullable `parentId`, optional previous slugs in `aliases` and a creation time. Document summaries include a nullable `folderId`. A scoped credential or guest link never grants access to this endpoint. A read-only deployment blocks changes.

Send JSON to `POST /api/folders`. Use the IDs returned by the list or create operation.

| Action | Example request | Result |
| --- | --- | --- |
| Create | `{"action":"create","name":"Backend","parentId":"<engineering-id>"}` | Folder record. Omit parentId at the root. |
| Rename | `{"action":"rename","id":"<id>","name":"Storage"}` | Updated record |
| Move a folder | `{"action":"move","id":"<id>","parentId":null}` | Move the entire subtree to the root or specify another parent ID |
| Move documents | `{"action":"assign","slugs":["design","review"],"folderId":"<id>"}` | One write for the batch. Use null to unfile. |
| Delete a folder | `{"action":"delete","id":"<id>"}` | Unfile direct documents and promote child folders one level |

Sibling names are unique ignoring case. Rename conflicting siblings before moving or promoting them. The server rejects cycles, unknown destinations and batches containing missing documents. Names support Unicode up to 100 UTF-16 code units and exclude slashes and control characters.

The private store creates `docs/_folders.json` on first use. Folder operations use the same SHA conflict retries as the document index. Assignments reference document instances using the internal state ID and creation time, with a creation-time fallback for old index rows. No data migration is needed. A move preserves bookmarks, permissions, revisions and update times.

The server uses [slugify-multilang](https://github.com/balck3py/slugify-multilag) to generate a short path for each folder. A collision or reserved route adds a numeric suffix (`-2`, `-3`, …). Legacy folders receive slugs on read and persist them on the next folder write. A rename keeps the previous path as an alias. A move keeps the slug. Old `/?folder=<id>` links resolve to the new path.

Owners open a folder at `/backend` and its documents at `/backend/design.html`, even when Backend is nested under Engineering. The viewer resolves the document by its permanent slug and uses authenticated metadata (`folderId` and root-to-leaf `folderPath`) to display clickable ancestors and refresh the URL. Existing `/design.html` links keep working. Share links stay flat. Neither guests nor scoped credentials receive the folder hierarchy.

Administrators may supply `folderId` on `POST /api/docs` and `PUT /api/docs/:slug`. Omit it to preserve placement on update. New documents default to unfiled. Publication and placement are separate writes. If the document was published but placement failed, the response includes the normal URL and a warning. Retry only the assignment.

```bash
node cli/agent-docs.mjs folders create Engineering
node cli/agent-docs.mjs folders create Backend --parent "$ENGINEERING_ID"
node cli/agent-docs.mjs folders
node cli/agent-docs.mjs push design.html --slug design --folder "$BACKEND_ID"
node cli/agent-docs.mjs move design review --folder "$BACKEND_ID"
node cli/agent-docs.mjs move review --folder unfiled
node cli/agent-docs.mjs folders rename "$BACKEND_ID" Storage
node cli/agent-docs.mjs folders move "$BACKEND_ID" --parent root
node cli/agent-docs.mjs folders delete "$ENGINEERING_ID"
```
