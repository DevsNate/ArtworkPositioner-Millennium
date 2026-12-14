# Artwork & Logo Positioner 2.0: native hooks redesign

Date: 2026-12-13
Status: draft for approval

## Intent

Artwork & Logo Positioner (v1.1) moves and resizes game logos and adjusts hero crops on Steam's
game page, with separate values for Desktop and Big Picture. It works from the outside. It
watches every Steam window for any DOM change, runs two once-a-second timers, works out the
current game from the route and history, and then overwrites the inline styles Steam just
rendered. When Steam re-renders, more observers notice and the plugin writes its values back.

The owner wants it rebuilt to **hook into Steam itself** instead of watching and correcting it.
Steam should draw the logo and hero where the user put them, as part of its normal render, with
no polling, no observers and no style fighting. While the engine is being replaced, the hero
also gets the same on-page drag editor the logo has.

## Goals

- Logo and hero positions are applied by Steam's own render code, via serve-time patches to
  Steam's UI bundle (the approach SteamGridDB-Millennium already uses in
  `C:\Projects\SteamGridDB-Millennium\backend\main.lua`, "Serve-time hooks").
- One code path for Desktop and Big Picture. Both modes render the game header with the same
  Steam components.
- An on-page editor for both artwork types:
  - **Logo:** drag to move, drag edges or corners to resize.
  - **Hero:** drag the banner to pan the crop.
  - Both share the same Done, double-click and Escape behavior, and the configurable Done
    button position.
- Every current feature keeps working:
  - separate Desktop and Big Picture values for each game
  - context-menu entries
  - the settings page, with hero sliders kept for fine-tuning
  - game-page preferences (header width, hero area, hero height)
  - import and export of the logo database
  - working alongside Steam's native "Adjust Logo Position" editor
  - migration from the original Logo Positioner and Hero Position plugins
- Existing users keep their saved positions without doing anything.
- Ship as a Millennium `.star` package (the `millennium.toml` format used by the owner's other
  plugins). This also fixes GitHub issue #1, where the v1.1 zip has backslash paths and unpacks
  wrongly on Linux.

## Non-goals

- Changing Steam's own stored logo position (`appDetailsStore` custom logo position). The plugin
  keeps its own data.
- Positioning other artwork (capsules, icons, library home backdrops).
- Any change to the SteamGridDB plugin.

## Anti-goals (a failure even if it works)

- Any `MutationObserver`, `ResizeObserver`, `setInterval` or re-check loop used to find the game
  page or keep positions applied.
- Writing inline styles or `!important` CSS over elements Steam renders, to correct what Steam
  drew.
- Editing Steam's `steamui` files on disk. Patches are applied only as Steam serves the bundle.
- Breaking Steam when the plugin is disabled, still loading, or a hook fails to match after a
  Steam update. In each of those cases Steam must render exactly as stock.
- Hard-coded Steam class-name hashes. They have already changed between Steam builds.

## Constraints and findings

- **Steam render points** (found in the installed client, both `steamui/sp.js` from 2026-11-11
  and the newer `steamui/chunk~5ad53110ba.js` from 2026-12-11; minified names differ between
  them, but the structure is the same):
  - **Logo box.** A function component receives
    `{logoPosition, strLogoImageURL, children, fnOnPositionChanged, fullscreen, editMode}`.
    It computes `{left, top, width, height}` in percent from Steam's five-pin `logoPosition`.
    That object is the single place where the logo's geometry is decided.
  - **Top capsule.** A class component renders the hero component
    (`appid: this.props.appid`, `rgHeaderImages`, …) and then the logo box
    (`strLogoImageURL: e[0], editMode, logoPosition: n || default, …`). It sets
    `--header-height` on its root `style`.
  - **Hero.** A class component with `this.props.appid` renders the header image with
    `className: … ImgSrc …, onLoad: this.OnHeaderLoad`.
  - **Game page.** The page component renders the top capsule with
    `appid: this.props.overview.appid` and has `this.context?.IN_GAMEPADUI`. This is the
    render-time signal for Big Picture versus Desktop. A single global UI mode isn't enough,
    because both UIs can be mounted in the same JS context.
  - **Context menu.** `!X.BKioskModeLocked()&&this.BuildManageSubmenu(a,b,c),`. SteamGridDB
    already patches this exact spot, so both plugins' patches must apply in either load order.
- Steam appears to be moving from one `sp.js` to hashed `chunk~*.js` files. **Support both
  layouts** (my call: stable and beta users can be on different builds, and this machine has
  both). The patches' `file` pattern covers both, and each regex tolerates both minifier styles.
  The check runs against saved fixtures of both bundles plus the installed client.
- **Millennium patch mechanics** (from SteamGridDB): `patches = { {file, find, transforms} }`
  returned from `backend/main.lua`. The first `find` match is the region, and each transform's
  `match`/`replace` is applied within it. `#{{self}}` expands to `window.PLUGIN_LIST['<id>']`.
  Patched code must be guarded as `(window.PLUGIN_LIST&&#{{self}})?.fn?.(…) ?? stockValue`, so
  it falls back to stock when the plugin is absent.
- **Hook order.** Patched function components must call the same number of React hooks whether
  or not the plugin is loaded, or React throws when the plugin loads or unloads while a page is
  mounted.
- **Data on disk today**, in `Steam/millennium/plugins/artwork-positioner/`:
  - `logo-data.json`: `{version:1, config:{context_menu, show_button, done_button_position},
    positions}`. Position keys are `"<appid>"` for Desktop and `"bigpicture:<appid>"` for Big
    Picture. Values are `{unit:"percent", x, y, width?, height?}`, as a percent of the logo's
    positioning parent. Legacy luthor112 values are pixel arrays `[x, y]`.
  - `offsets.json`: hero offsets in px, clamped to −600…600. Keys are `<appid>`,
    `vertical:<appid>`, `desktop:<appid>` and `desktop-vertical:<appid>`.
  - `generated/hero-position.css`: no longer needed.
  - Game-page preferences currently live in browser `localStorage`
    (`artwork-positioner:game-page-hero:settings:v1`).
- A `.star` plugin keeps its data in `Steam/millennium/plugins/<folder>/`, the same place the
  v1.1 install lives. The v1.1 folder also holds `plugin.json` and its code.

## Approaches considered

1. **Serve-time patches to Steam's bundle (chosen).** The backend edits Steam's UI code as it is
   served, so Steam asks the plugin for geometry while it renders.
   - Pros: no observers or timers, the same path for both modes, and proven in the owner's
     SteamGridDB port.
   - Cons: a Steam update can rename code and break a match. A miss is safe (stock render), and
     the check script catches it.
2. **Runtime React patching** (Decky-style `routerHook` + `afterPatch`). This covers Big Picture,
   but Millennium has no desktop-library equivalent, so desktop would still need observers.
   Rejected.
3. **Keep the DOM approach and trim it** (drop timers, narrow the observers). Cheapest, but it
   keeps exactly the behavior the owner wants gone. Rejected.

## Design

### Package

- Move to `millennium.toml` with a Lua backend and a `starlight pack` build to
  `dist/artwork-positioner.star`, mirroring SteamGridDB-Millennium's `package.json` scripts.
- Remove `plugin.json`, the `@steambrew/ttc` build and the zip release.
- The GitHub workflow builds the `.star` and attaches it to releases.
- Plugin id: `artwork-and-logo-positioner`, the same name v1.1's `plugin.json` uses, so
  Millennium treats 2.0 as the same plugin where it can (my call).
- The data path stays hard-coded to v1.1's folder, `Steam/millennium/plugins/artwork-positioner/`.
  The id doesn't decide where data lives; the backend does.

### Hooks (serve-time patches)

Each hook is guarded so Steam renders stock without the plugin.

1. **Logo geometry.** In the logo box, replace the computed `{left, top, width, height}` with
   `SELF?.logoBox?.(props, stock) ?? stock`.
   - The plugin returns its saved percent geometry for this game and mode. When it has nothing
     saved, or Steam's native edit mode is on (`props.editMode`), it returns the stock object.
   - The logo box also reads a plugin store version through Steam's own
     `useSyncExternalStore`, with inline fallbacks. Saved changes then re-render it
     immediately, and the hook count stays fixed whether or not the plugin is loaded.
2. **Context into the logo box.** The game page passes its appid and `IN_GAMEPADUI` down
   through the top capsule to the logo box and hero as extra props. The plugin never infers
   the game or the mode from the DOM, route or history.
3. **Hero crop.** On the hero image element, add
   `style: SELF?.heroStyle?.(appid, mode) ?? undefined`. This applies `object-position` from the
   saved px offsets, for example `calc(50% + Xpx) calc(50% + Ypx)`. It has to re-render on
   change just like the logo.
   - This component is the game-details header only, so Big Picture's library and home
     backdrops stay centered without the special scoping v1.1 needed.
4. **Editor mount.** In the top capsule's children, add `SELF?.capsuleOverlay?.(context)`. That
   returns the plugin's editor (or `null`), mounted inside Steam's header with the right
   coordinates and stacking.
5. **Context menu.** After Manage, add `SELF?.libraryMenuItems?.(apps)`, returning "Adjust Logo
   Position" and "Adjust Hero Position", in that order. These are returned only when that game's page is open in
   that window (see Editors), and they respect the existing `context_menu` setting.
6. **Window setup** (only if needed). Use a `CreatePopup` hook like SteamGridDB's to give a new
   window the plugin's static stylesheet (the editor and game-page preferences) before Steam
   renders into it.

**Hook health.** Each hook reports to the plugin once when it first runs. The settings page
lists any hook that hasn't reported since the game page was last opened, as "Steam changed;
this feature is inactive until an update". Nothing else changes when a hook is missing.

### Editors

- Open from the context menu, from the settings page, or from the existing on-page shortcut
  (`show_button`). One editor at a time.
- **Game page only** (owner's decision): the editors are offered only while that game's page is
  open, so a misclick elsewhere never navigates anywhere.
  - The overlay (hook 4) registers "header for appid Y is mounted in this window" on mount and
    clears it on unmount.
  - The context-menu items appear only when the menu's single app matches a mounted header in
    the same window. On the desktop, that includes right-clicking the same game in the sidebar
    while its page is open. Everywhere else (grid, home, collections, other games in the
    sidebar) the items don't exist.
  - On the settings page, the editor buttons act on the game whose page is open in that mode,
    and they are disabled with a short note when there is none.
- **Menu items arrive with the menu:** they are returned from inside Steam's own menu build
  (hook 5), in the same render as Manage. They never pop in after the menu appears, which v1.1
  does today because it inserts them after observing the DOM.
- The overlay renders in the header (hook 4). It edits a draft in the plugin store, so Steam's
  logo and hero re-render live through hooks 1 and 3.
  - **Done** (button at `done_button_position`, double-click, or Escape) saves the draft.
  - **Cancel** discards it.
  - **Reset** clears this game and mode back to Steam's default.
- **Logo:** behaves as in v1.1:
  - drag the box to move it, drag edges or corners to resize
  - keep size while moving
  - clamp above the play bar
  - store x/y/width/height in percent
- **Hero:** drag the banner to pan, with a center guide and a "Center" action for each axis.
  - Values stay in px within −600…600 and use the same keys, so they work with the settings
    sliders and existing data.
- **Big Picture with a controller** (my call, can be cut):
  - D-pad nudges the position, a modifier plus D-pad resizes the logo
  - A is Done, B is Cancel, Y is Reset
  - controller hints use Steam's footer
- **Steam's native "Adjust Logo Position":** while it's active, the plugin passes Steam's
  geometry through untouched. Saving there clears the plugin's position for that game and mode,
  as v1.1 does today.

### Settings page

The same sections: Logo preferences, Game page preferences, Hero position (sliders plus Center
buttons), import/export, plus hook health. Settings are read from the plugin store, with no
timers. The settings page learns the current game from the store, which the hooks keep up to
date. It no longer re-reads the route every second.

### Game-page preferences

Header width, hero area and hero height move from hard-coded class hashes to one of two routes:

- `--header-height` and the related height props, set at the top capsule's existing `style`
  (hook point already in the top capsule), or
- CSS built from Steam's class-name modules found at runtime (`findModule`).

The builder picks per setting. Neither route may use observers.

### Data and migration

- Disk is the only source of truth (`logo-data.json`, `offsets.json`, plus a new `settings.json`
  for game-page preferences). Browser storage is read once for migration and then ignored.
- File formats and keys stay the same, so a downgrade to v1.1 still reads them.
- **Migration on first run:**
  - game-page preferences from `localStorage` into `settings.json`
  - remaining luthor112 `localStorage` data and Hero Position's `offsets.json`, as v1.1 does
  - delete `generated/hero-position.css`
- **v1.1 still installed and enabled** (detected by its runtime global,
  `window.__ARTWORK_POSITIONER_WINDOW_HOOK__`, or by its code in the folder): 2.0 stands down.
  Its hooks return stock values, it adds no menu items, and the settings page explains how to
  disable or remove v1.1 (my call). This stops the two versions fighting over the same logo.
  Release notes say the same. The plugin does not delete the user's files.
- **Legacy pixel arrays** (`[x, y]`) can't be converted at render time without DOM sizes. The
  overlay converts one the first time it is mounted for that game. Until then, Steam's default
  position is used.

### Checks

`pnpm check`, modelled on SteamGridDB's `scripts/checks/serve-patches.mjs`, applies the Lua
patches to the installed Steam bundle (whichever served file holds each target). It asserts:

- each `find` matches exactly once and each transform matches once in its region
- the patched JS still parses
- every guard returns the stock value when `PLUGIN_LIST` is missing, empty, or lacks a function
- the logo-box hook count is identical with and without the plugin
- the menu patch applies alongside SteamGridDB's menu patch, in both orders

There are also unit checks for the geometry, the migration and the key formats.

### What is removed

`window-runtime.ts` and every observer, interval and inline-style write, the DOM, route and
history app-id detection, the desktop hero popout window and the Big Picture
`/hero-position/:appid` route (both replaced by the on-page editor), `generated/hero-position.css` and its Lua generator, the
`@steambrew/ttc` build, and the zip packaging.

## Left to the builder

- The exact regexes and minified-name handling for each hook, and how props are threaded from
  the page to the logo box and hero.
- How class components (top capsule, hero) re-render on store changes without DOM writes, for
  example a store subscription registered from the patched render.
- Internal module layout (shared store, hooks API, editors, settings).
- Visual details of the overlay (handles, guides, the Done button look) within Steam's style.
- Per-setting choice between the two game-page preference routes above.

## Revisions after live testing (2026-12-13)

- **Header right-click menu** (Set Custom Background, ...): a sixth serve patch adds *Adjust Hero Position* at the end, points Steam's own *Adjust Logo Position* at the plugin's logo editor whenever the plugin's items are offered (Steam's editor otherwise), and makes *Reset Logo Position* (shown for plugin positions too) clear both the plugin's and Steam's position.
- **Steam's native logo editor** (only reachable with the menu items off) no longer clears the plugin position on open; finishing it (Done) hands the logo back to Steam. Detected in the `logoBox` hook, which Steam calls on every capsule render.
- **Editor UI**: the logo frame is Steam's own `BoxSizerGridBox` grid (class names found at runtime); no dimming, labels or hints. Both editors show only Reset / Cancel / Done in the configured corner. Drags listen on the page window, not pointer capture.
- **Data safety**: Millennium's ffi delivers replies already parsed. The store accepts objects or JSON text, requires `ok: true` from `get_state` (retrying for ~10 s), and never writes when it couldn't load. Browser-storage migration runs once (`browserMigrated` in settings.json).
- Done without a change saves nothing; reopening starts from the exact saved geometry; moves keep 5% of the logo on screen.
