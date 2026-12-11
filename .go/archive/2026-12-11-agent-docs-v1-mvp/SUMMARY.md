# Archive Summary: Agent Docs (v1 MVP)

- **Topic**: `agent-docs-v1-mvp` | **Date**: `2026-12-12` | **Review**: `passed`
- **Supersedes / Builds On**: none

## Background
AI coding agents outside Claude lack a lightweight, enterprise-safe way to publish generated HTML deliverables (proposals, diagrams, prototypes) as live web pages with private-by-default access, revocable sharing, stable semantic URLs, and instant multi-version history without triggering slow static rebuilds.

## Approach
Built a zero-dependency greenfield Node.js + vanilla web app (`C:\github\agent-docs`) combining a **single private GitHub repository (dual-branch)** with **Vercel** serverless proxy routes:
- `[Irreversible]` **Dual-branch private repo (`main` app code + orphan `data` branch)**: Keeps enterprise content strictly private while avoiding Vercel rebuild lag on document writes (`data` branch carries `{"git":{"deploymentEnabled":false}}` plus Vercel Ignored Build Step).
- `[Irreversible]` **Immutable snapshots (`docs/<slug>/v1.html`, `v2.html`, ...) + `meta.json` (`format: "html"`)**: Guarantees zero-wait refresh (`no-store` on meta, `immutable` on version payloads), instant top-left version switching, and future `.md` expansion without migration.
- `[Irreversible]` **Semantic URL `/<slug>.html` (1–10 English kebab-case words) + revocable `?s=<shareKey>`**: Readable URLs stay stable across updates while unauthorized requests return `404` and share links revoke/rotate in one click.
- `[Irreversible]` **Origin-isolated rendering**: `<iframe sandbox="allow-scripts" referrerpolicy="no-referrer">` (no `allow-same-origin`) plus `text/plain` + `CSP: sandbox` on raw snapshot endpoints.

## Conclusion
- Implemented full MVP across `lib/` (`auth`, `http`, `github-store`, `doc-service`, `runtime`), `api/` (`auth`, `docs`, `docs/[id]`, `docs/[id]/v/[num]`), `public/` (`index.html`, `_viewer.html`, `_app.js`, `_app.css` totaling **7.4 KB gzip**), `cli/` (`agent-docs.mjs`, bilingual `AGENT_PROMPT.md`), `scripts/dev-server.mjs`, `vercel.json`, and bilingual `README.md` / `README.zh-CN.md`.
- Independent code review caught 3 Critical (orphan `data` branch build trigger, GitHub `422` without `sha` on partial failure, Vercel pre-rewrite CSP matching) and 8 Important issues; all fixed and covered by automated tests.
- Verified with `npm test` (`node --test tests/*.test.mjs`): **11/11 passing** (5 suites, 0 failures).
- Deferred limits: `shortcut: single OWNER_TOKEN + single AI_TOKEN, upgrade when team multi-user editing is needed`; Markdown rendering deferred to v2; live private GitHub + Vercel deployment still to be verified on first push.
