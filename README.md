# Artwork & Logo Positioner

A [Millennium](https://steambrew.app/) plugin for moving and resizing game logos and panning hero artwork right on the Steam game page, in Desktop and Big Picture.

The rewrite hooks into Steam's own game-page code instead of watching the page: there is no polling, no MutationObserver and no rewriting of Steam's styles. Steam itself draws the logo and hero at your saved positions, so they're right from the first frame and never flicker back.

## Features

- **Adjust Logo Position**: drag the logo, or drag an edge or corner to resize it. The editor uses Steam's own resize grid, with just **Reset**, **Cancel** and **Done** in the corner.
- **Adjust Hero Position**: drag the banner to pan the hero crop (−600 to 600 px per axis).
- Separate Desktop and Big Picture records for every game.
- Both editors are in the game's cog menu, only on that game's own page. In the right-click menu on the header artwork, Steam's own **Adjust Logo Position** opens the logo editor and **Adjust Hero Position** (and **Reset Hero Position** once the hero has been moved) is added at the end.
- **Reset Logo Position** in the header menu clears the plugin's position (and Steam's own, if it has one).
- Controller support in Big Picture: A = Done, B = Cancel, Y = Reset, X switches between move and resize, and the D-pad nudges.
- Settings: Done-button corner, menu items on/off, logo import/export, game-page header size (Desktop), and a hook status list.

Shortcuts: **Esc** or a double-click saves and closes an editor.

## Installation

1. Install [Millennium](https://steambrew.app/).
2. Download `artwork-and-logo-positioner.star` from the [latest release](https://github.com/DevsNate/ArtworkPositioner-Millennium/releases/latest).
3. Put it in `Steam/millennium/plugins/`.
4. Enable **Artwork & Logo Positioner** in Millennium and restart Steam.

### Migrating from the legacy 1.1 release

Your saved positions carry over. They stay in `Steam/millennium/plugins/artwork-positioner/`:

- `logo-data.json`: logo positions and logo settings
- `offsets.json`: hero offsets
- `settings.json`: page settings

Remove the 1.1 code from that folder (`plugin.json`, `.millennium`, `backend`, `frontend`) and keep the `.json` files. The rewrite waits for the legacy plugin to be disabled and shows a notice in its settings.

Positions from luthor112's Logo Positioner, and 1.1's browser-storage data, are imported once.

## How it works

The Lua backend registers serve-time patches for Steam's UI bundle (`sp.js`, or the `chunk~*.js` that holds the game page in newer builds). Steam's own render code then:

- asks the plugin for the logo box's geometry and the hero's `object-position`
- mounts the plugin's editor inside the game header
- adds the menu items when it builds the cog and header menus

Every hook falls back to Steam's stock value if the plugin isn't loaded or throws.

## Development

Requirements: Node.js 22+ and pnpm 10.

```powershell
pnpm install --frozen-lockfile
pnpm build   # dist/artwork-and-logo-positioner.star
pnpm check   # typecheck, unit checks, and the patches against your installed Steam
```

`pnpm check` applies every patch to the installed Steam bundle (set `STEAM_PATH` if Steam isn't in the default folder) and checks that each one matches exactly once and that the result still parses.

## Credits

- Logo positioning is based on and substantially extends [luthor112/steam-logo-pos](https://github.com/luthor112/steam-logo-pos).
- Hero Position and Artwork & Logo Positioner by [DevsNate](https://github.com/DevsNate).
- Built for [Millennium](https://github.com/SteamClientHomebrew/Millennium).

## License

[MIT](LICENSE)
