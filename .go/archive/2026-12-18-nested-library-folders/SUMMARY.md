# Archive Summary: Nested Library folders

- **Topic**: `nested-library-folders` | **Date**: `2026-12-18` | **Review**: `passed`
- **Supersedes / Builds On**: `agent-docs-v1-mvp`

## Background

The flat Library made related documents difficult to browse. Owners needed nested folders, memorable paths and a way back to each parent from the reader. Existing bookmarks, share permissions and immutable versions had to survive reorganization.

## Approach

Keep folder IDs, parent relationships, slug aliases and document assignments in the private `docs/_folders.json` index. Reuse optimistic retries and validate the tree on each write. Moves leave snapshots and permissions intact. Deleting a folder promotes its children and unfiles its direct documents.

Generate globally unique multilingual slugs with `slugify-multilang`. Only the immediate folder appears in the owner URL. The authenticated reader displays clickable ancestors beside the title and collapses them when space is tight. Old URLs still resolve. Shared links stay flat and private folder metadata remains restricted to administrators.

## Conclusion

Implemented folder storage and access in `lib/folders.mjs` and `api/folders.mjs`, Library controls, reader navigation, local and Vercel routes, and optional placement through the API, CLI, MCP and Skill. Publication and placement are separate writes. If placement fails, retry only the move.

All 8 tasks passed review. All 45 tests passed across 8 suites. Chromium covered 320–1440 px, old links, guest isolation and keyboard navigation. The user accepted the Vercel Preview of `c3a222a` on isolated preview data.
