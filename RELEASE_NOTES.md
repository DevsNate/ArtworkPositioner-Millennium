# Artwork & Logo Positioner v1.0

The first release of the rewritten plugin hooks into Steam's own game-page code. Steam now draws your logos and heroes at your saved positions directly. There's no polling, no flicker, and nothing for Steam's re-renders to undo.

## What's new

- On-page editors for both the logo and the hero. Drag to move, use Steam's own grid to resize, and drag the banner to pan the hero.
- Just **Reset**, **Cancel** and **Done**, in the corner you choose.
- **Adjust Logo Position** and **Adjust Hero Position** in the game's cog menu, only on that game's page. In the header's right-click menu, Steam's own **Adjust Logo Position** opens the logo editor and **Adjust Hero Position** (and **Reset Hero Position** once the hero has been moved) is added at the end.
- **Reset Logo Position** clears the plugin's position as well as Steam's.
- Ships as one file: `artwork-and-logo-positioner.star`.

## Migrating from the legacy 1.1 release

Your positions and offsets carry over from `millennium/plugins/artwork-positioner`. Remove 1.1's code there (`plugin.json`, `.millennium`, `backend`, `frontend`) and keep the `.json` files.
