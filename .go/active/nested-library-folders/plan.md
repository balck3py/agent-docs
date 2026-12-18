# Nested Library folders
## Tasks
- [x] T1 Store and validate nested folders, assignments, safe deletion and retries.
- [x] T2 Enforce API access rules, read-only behavior and optional publication placement.
- [x] T3 Integrate folder browsing, navigation, search and template creation.
- [x] T4 Add single, batch and drag moves, keyboard and touch alternatives.
- [x] T5 Update CLI, MCP, English Skill and bilingual documentation.
- [x] T6 Verify storage, permissions, API, clients, browser interactions and visual layouts.
- [x] T7 Add readable multilingual paths, legacy link resolution and private, clickable viewer breadcrumbs.

## Verification and handoff

- Local implementation on `feat/nested-library-folders`, based on `main` at `2510f0d`. Previous change `agent-docs-v1-mvp` already archived.
- `npm test` passed 45 tests across 8 suites. Includes legacy index upgrades, replacement documents, assignment failure after publication, permissions, retries, same-name conflicts and cycle detection.
- Chromium with a temporary local store verified grid/list layouts, light/dark themes, three-level navigation with reload and back, folder actions, filtered search, multi-select, drag and drop, new template placement, existing thumbnail reuse and read-only UI. Checked widths from 320 to 1280 px.
- Verified folder and document links, legacy URLs, renamed folders, version selection, guest isolation and unfiling in Chromium at widths from 320 to 1440 px.
- Checked inline breadcrumbs and title alignment, collapsed parent navigation, Escape and the library link in the title menu at desktop and mobile widths.
- Preview uses the separate data-preview branch. No production data writes or production deployment. Keep active pending acceptance. Archive separately after acceptance.
