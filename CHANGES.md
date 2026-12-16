# Changes

## Mobile and interaction refinement

- Fixed the viewport shell and constrained scrolling to the main content pane, restoring normal mouse-wheel scrolling in long browse lists.
- Removed the custom pull-to-refresh implementation and its touch listeners.
- Changed affirmation cards to a compact two-column mobile grid; the Explore view targets a 2 × 3 layout without a mobile scrollbar.
- Added horizontal touch swipes between the four primary tabs.
- Added bulk-add for every UID in the current browse category, including items not yet fetched into the visible page.
- Made the selected-material list in Spell collapsible by default. Tapping a material opens its Discover view; the remove control remains separate.
- Added one-tap clear-all for selected materials.
- Removed the redundant refresh action from Browse.

## Build pipeline

- Restored native Deno HTML bundling with browser targeting and minification.
- JavaScript imports the stylesheet; Deno emits the bundled, hashed JS/CSS assets and rewrites `dist/index.html`.
- The build script cleans stale output before bundling. `dist/` is generated at build time and is not included in this source archive.
