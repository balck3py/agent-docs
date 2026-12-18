# Archive Summary: Reader Library shortcut

- **Topic**: `reader-library-shortcut` | **Date**: `2026-12-18` | **Review**: `passed`
- **Supersedes / Builds On**: `nested-library-folders`

## Background

Moving the Library link into the document title menu cost a click. The user wanted the original shortcut back alongside the inline folder trail.

## Approach

Restore the accessible home link at the left edge of the toolbar. Bundle the landing site's small purple A icon locally and reserve room for the title on narrow screens. Keep folder links, history controls and guest restrictions intact.

## Conclusion

Owners and members can click the icon to return directly to the Library. The reader and Library tabs share the local SVG. Updated the local server, bilingual guides and regression coverage. All 46 tests passed. Chromium verified keyboard and pointer navigation, scoped members, guests and single-line layout from 320 to 1440 px.
