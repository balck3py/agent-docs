# Nested Library folders

## Resume Snapshot

- Phase `archived`. Review passed. The user accepted the inline reader layout after the final Preview. No open implementation tasks.
- Branch `feat/nested-library-folders` based on `main` at `2510f0d`. The previous change `agent-docs-v1-mvp` is archived.
- The [design](design.md) describes the storage, permissions, URL and reader decisions. [Architecture](../../../docs/ARCHITECTURE.md#library-folders) covers the API and CLI.
- The user requested archival followed by a merge to main and production deployment. The verification below records the accepted Preview before release.

## Tasks
- [x] T1 Store and validate nested folders, assignments, safe deletion and retries.
- [x] T2 Enforce API access rules, read-only behavior and optional publication placement.
- [x] T3 Integrate folder browsing, navigation, search and template creation.
- [x] T4 Add single, batch and drag moves, keyboard and touch alternatives.
- [x] T5 Update CLI, MCP, English Skill and bilingual documentation.
- [x] T6 Verify storage, permissions, API, clients, browser interactions and visual layouts.
- [x] T7 Add readable multilingual paths, legacy link resolution and private, clickable viewer breadcrumbs.
- [x] T8 Put the folder trail and title on one line, remove the Library icon, relocate the root link to the title menu and verify overflow navigation in Preview.

## Verification and handoff

| Tasks | Commit | Main files |
| --- | --- | --- |
| T1–T2 | `829aecf` | `lib/folders.mjs`, `lib/doc-service.mjs`, `api/folders.mjs`, `api/docs.mjs`, `api/docs/[id].mjs` |
| T3–T4 | `829aecf` | `public/index.html`, `public/_folders.js`, `public/_library.js`, `public/_library.css`, `public/_templates.js` |
| T5–T6 | `829aecf` | `cli/agent-docs.mjs`, `cli/mcp.mjs`, `public/agent-docs/SKILL.md`, READMEs, docs and tests |
| T7 | `50b46f7` | Folder service, document API, Library, viewer, `scripts/dev-server.mjs`, `vercel.json` and tests |
| T8 | `c3a222a` | `public/_viewer.html`, `public/_app.js`, `public/_app.css` and READMEs |

### Verification results

- `npm test` passed 45 tests across 8 suites. Includes legacy index upgrades, replacement documents, assignment failure after publication, permissions, retries, same-name conflicts and cycle detection.
- Chromium with a temporary local store verified grid/list layouts, light/dark themes, three-level navigation with reload and back, folder actions, filtered search, multi-select, drag and drop, new template placement, existing thumbnail reuse and read-only UI. Checked widths from 320 to 1280 px.
- Verified folder and document links, legacy URLs, renamed folders, version selection, guest isolation and unfiling in Chromium at widths from 320 to 1440 px.
- Checked inline breadcrumbs and title alignment, collapsed parent navigation, Escape and the library link in the title menu at 320, 390, 560, 820, 821, 1024 and 1440 px. The folder and title center lines matched at each width. Verified long names and guest restrictions separately.
- Vercel Preview `dpl_EdbZUXht6PSjjPvkhjc39n8Bh2ng` served `c3a222a` with the separate `data-preview` data branch. Verified the folder API, document metadata, Unicode and flat routes, template route, viewer toolbar markup, styles and scripts. Vercel appended a preview script outside the toolbar. Temporary automation access was revoked.
- Preview testing left production data and deployment unchanged. The user accepted this Preview on 2026-12-18.
