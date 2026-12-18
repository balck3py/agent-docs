# Nested Library folders

## Scope

Build on the archived `agent-docs-v1-mvp`. Owners can organize existing documents into nested folders and navigate back from a document to any ancestor. A folder is private Library metadata. Document identifiers, snapshots, versions, sharing rules and update times remain independent of placement.

## Storage and integrity

- `lib/folders.mjs` creates `docs/_folders.json` on the first write. A folder has a stable ID, parent ID (null at the root), display name, creation time, slug and optional aliases. Each document instance has at most one assignment. Check creation time and, when available, the internal state ID so that reusing a document slug cannot transfer an old assignment.
- Validate names, sibling uniqueness, parent existence and cycles on each optimistic write attempt. Apply a batch move in one folder-index write.
- Deleting a folder unfiles direct documents and promotes its children one level. Reject the operation if promotion would create duplicate sibling names. Keep the entire document history.
- Publishing a snapshot and placing it are separate operations. If placement fails, return the published URL and a warning. Retry only the assignment. A folder-index read failure must still allow access to an authorized document through its flat URL.

## Access and agent workflows

- Owners and administrator AI clients can list and manage folders through `/api/folders`. Read-only deployments block writes. Folder membership grants no access. Scoped credentials and share links receive no folder hierarchy.
- The CLI, MCP tools and English Skill resolve requested paths by parent ID. A new document defaults to unfiled. An update without `folderId` keeps its location. Explicit moves do not create versions.
- Owner document metadata provides the current URL and a root-to-leaf `folderPath`. Generated share URLs stay flat. An owner URL can reveal a folder name, so use the sharing action for recipients.

## Paths and compatibility

- The server uses `slugify-multilang` to generate a globally unique folder slug. Reserve application routes and existing aliases. Use `folder` for an empty result and numeric suffixes such as `-2` for collisions. Legacy folders get deterministic slugs on read, persisted on the next folder write.
- For Engineering → Backend → Design, use `/backend` and `/backend/design.html`. Including only the immediate folder keeps URLs short and avoids changing descendant paths when moving a subtree.
- Renaming keeps the previous folder slug as an alias. Existing `/?folder=<id>` bookmarks resolve to the current folder. The viewer resolves the permanent document slug independently of the supplied folder prefix and uses authorized metadata to update the address. Flat links, earlier prefixes and historical version selections remain usable.
- Keep the local server and Vercel rewrites consistent. Exclude API, template and Skill paths from folder matching.

## Library and reader

- The Library root includes all documents. Folder views show direct children. Keep global search, Unfiled, grid and list views, browser history, light and dark themes and templates under New. Offer single and batch moves with menu, keyboard, touch and drag options.
- In the reader toolbar, show clickable folders and the document title on one line. Remove the leading Library icon. Put **Your library** in the title menu alongside version history for signed-in owners and members.
- When the path exceeds the available width, keep the direct folder and title visible and put earlier folders in **…**. Truncate long labels and hide the inline version label on narrow layouts. Escape closes the folder menu first. Browsers without popover support can scroll the path horizontally.
- Unfiled documents and guest views have no breadcrumb or leading separator. Keep the existing toolbar visibility preference and width controls.
