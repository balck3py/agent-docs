# Nested Library folders

Builds on the archived agent-docs-v1-mvp. Keep documents flat and immutable. Organizing a library must never move snapshot files, invalidate links, change access, change update order or create versions.

- Keep a private, lazily created docs/_folders.json alongside the existing index. Use immutable folder IDs, parent references and one assignment per document instance. Resolve moves by ID, validate siblings and ancestry on each optimistic retry, and make batch moves a single write.
- Owners and privileged AI clients manage folders. Team grants and guest URLs do not expose folder metadata. Respect read-only deployments. No permissions inherited from parents.
- Deleting a folder unfiles its direct documents and promotes its children one level. Prevent cycles and ambiguous sibling names. Never cascade deletes.
- Keep the root as the global library. Folder views show direct children. Preserve search across the library, breadcrumbs and browser history, compact folder tiles, Unfiled, grid/list, selection, drag, accessible menu alternatives and the existing themes. Move templates into New.
- Provide opt-in API, CLI, MCP and Skill workflows. Preserve placement on normal updates. Use slugify-multilang only on the server for globally unique folder paths. Preserve aliases and flat document links. Show the authenticated hierarchy inline before the title. Collapse ancestors into an overflow menu when space is tight. Keep only the immediate folder in the URL.
