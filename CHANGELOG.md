# Changelog

## 1.0 - 2026-12-18

### Changed

- Rebuilt on Steam's own game-page code (serve-time patches) instead of watching the page: no polling, MutationObserver or style rewriting. Logos and heroes are drawn by Steam at the saved positions from the first frame.
- Packaged as a single `.star` file.
- The logo editor uses Steam's own resize grid, and both editors show only Reset, Cancel and Done in the chosen corner.
- The hero is now adjusted by dragging the banner on the page. The separate hero window is gone.
- Menu items appear only on the game's own page, and arrive with the menu.

### Added

- In the header artwork's right-click menu, Steam's own **Adjust Logo Position** opens the plugin's logo editor, and **Adjust Hero Position** (and **Reset Hero Position** once the hero has been moved) is added at the end.
- **Reset Logo Position** also clears the plugin's position.
- Done without changes no longer saves anything.
- Moves keep part of the logo on screen.

### Fixed

- Steam's own **Adjust Logo Position** no longer wipes the plugin's position just by opening it. Its Done hands the logo back to Steam.
- Reopening the editor starts from the exact saved geometry.
- Browser-storage data from 1.1 is imported once, so removed positions don't come back.
- Saved data is never overwritten when Steam's backend isn't ready at startup.

## Legacy 1.1 - 2026-08-01

### Added

- Added game header width, hero-area, and hero-height controls.
- Added eight selectable positions for the logo editor's Done button.
- Added double-click and Escape shortcuts for confirming logo edits.

### Changed

- Redesigned settings with native Steam controls, full-width sliders, and compact three-button offset controls.
- Hero-area and hero-height overrides now default to Steam-controlled values instead of estimated defaults.

### Fixed

- Big Picture hero offsets now apply only to the active game-details hero.
- Logos can now be moved and resized down to the actual playbar boundary.
- Fixed slider sizing, alignment, value placement, and collapsed tracks.

## Legacy 1.0.0 - 2026-07-17

Initial public release of Artwork Positioner.

### Added

- A combined Millennium plugin for logo and hero positioning.
- Logo dragging, edge/corner resizing, reset, import, and export.
- Horizontal and vertical hero crop controls.
- Independent Desktop and Big Picture values for both artwork types.
- Context-menu actions for both editors, with the logo action placed after the hero action.
- Automatic migration from Logo Positioner browser data and Hero Position offsets.
- Disk-backed logo persistence and narrowly scoped generated hero CSS.

### Reliability

- Uses one exclusive logo runtime state for idle, plugin editing, and Steam native editing.
- Reapplies saved logo geometry after Steam page rerenders and SteamGridDB logo replacements.
- Preserves logo width and height while moving a previously resized logo.
- Keeps plugin resize controls separate from Steam's native logo editor.
- Uses event-driven mutation and resize observation without logo timers or polling.
- Cleans up window controllers and observers when the plugin unloads or reloads.

### Safety

- Does not modify Steam-managed `steamui` files.
- Keeps generated hero CSS and all saved data inside the plugin directory.
- Excludes runtime databases from source control and release packages.
