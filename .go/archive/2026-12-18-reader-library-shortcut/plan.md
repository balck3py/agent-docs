# Reader Library shortcut

## Resume Snapshot

Follow-up to `nested-library-folders` on `feat/nested-library-folders`, based on `675cf3c`. The user requested a direct release after verification.

## Tasks
- [x] T1 Restore the icon link and local asset, preserving inline navigation.
- [x] T2 Update user guides and verify routing, permissions and responsive layout.

## Review and checks

- Verified the icon against the landing repository and checked the local SVG route and accessible link. The existing permissions check controls visibility.
- All 46 tests passed. Chromium verified mouse and keyboard navigation, guest isolation, direct return for scoped members, dark and light themes, and single-line alignment at seven widths from 320 to 1440 px.
