// The functions Steam's patched code calls: right values, stock fallbacks, and
// never a throw into Steam's render.
import assert from 'node:assert/strict';
import { loadTs } from './lib/load-ts.mjs';

const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) };
const { createStore } = loadTs('frontend/core/store.ts');
const { createHooks } = loadTs('frontend/steam/hooks.ts', { modules: { react } });
const plain = (value) => JSON.parse(JSON.stringify(value));
const backend = {
  getState: async () => JSON.stringify({ ok: true, logo: { positions: { 400: { unit: 'percent', x: 5, y: 6 } } }, offsets: { 'desktop:400': 10 } }),
  setLogoData: async () => '{"ok":true}', setHeroOffsets: async () => '{"ok":true}', setSettings: async () => '{"ok":true}',
};
const Overlay = () => null;
const MenuItem = () => null;
const stock = { left: '0%', top: '50%', width: '50%', height: '50%' };

let legacy = false;
const store = createStore();
await store.load(backend, null, () => legacy);
const hooks = createHooks(store, { Overlay, MenuItem });

// Logo
assert.deepEqual(plain(hooks.logoBox(400, false, false)), { unit: 'percent', x: 5, y: 6 });
assert.equal(hooks.logoBox(400, true, false), undefined, 'Big Picture has its own record');
assert.equal(hooks.logoBox(400, false, true), undefined, "Steam's native editor draws Steam's geometry");
assert.equal(hooks.logoBox(400, false, true), undefined, 'still open');
assert.ok(store.getLogoPosition(400, 'desktop'), 'opening it keeps the saved position');
assert.equal(hooks.logoBox(400, false, false), undefined, "finishing it: Steam's saved position shows");
await Promise.resolve();
assert.equal(store.getLogoPosition(400, 'desktop'), null, '...and replaces the plugin one');
assert.equal(hooks.logoBox(400, false, false), undefined);
store.setLogoPosition(400, 'desktop', { unit: 'percent', x: 5, y: 6 });
assert.equal(hooks.logoBox('abc', false, false), undefined);
assert.deepEqual(plain(hooks.applyLogoBox(hooks.logoBox(400, false, false), stock)), { left: '5%', top: '6%', width: '50%', height: '50%' });
assert.equal(hooks.applyLogoBox(undefined, stock), stock);
assert.equal(hooks.applyLogoBox({ unit: 'percent', get x() { throw new Error('boom'); } }, stock), stock, 'a throw falls back to stock');
assert.ok(store.hookSeen('mode') && store.hookSeen('logoBox') && store.hookSeen('applyLogoBox'));

// Hero
assert.deepEqual(plain(hooks.heroStyle(400, false)), { objectPosition: 'calc(50% + 10px) calc(50% + 0px)', '--ap-hero-position': 'calc(50% + 10px) calc(50% + 0px)' });
assert.equal(hooks.heroStyle(400, true), undefined, 'centered: no style at all');
assert.equal(hooks.applyHeroStyle(undefined), undefined);
// A theme that pins the hero with object-position !important (Fluenty+ does)
// must lose to the saved crop: the overlay's rule applies the custom property.
const { editorStyles } = loadTs('frontend/editor/styles.ts');
assert.match(editorStyles, /img:is\(\[style\*="--ap-hero-position"\], #[\w-]+\) \{ object-position: var\(--ap-hero-position\) !important; \}/);

// Live drafts while editing
const token = store.registerHeader({ appid: 400, mode: 'desktop', window: null });
store.beginEdit('hero', 400, 'desktop');
store.updateDraft({ x: -20, y: 30 });
assert.deepEqual(plain(hooks.heroStyle(400, false)), { objectPosition: 'calc(50% - 20px) calc(50% + 30px)', '--ap-hero-position': 'calc(50% - 20px) calc(50% + 30px)' });
store.cancelEdit();
store.beginEdit('logo', 400, 'desktop');
assert.equal(hooks.logoBox(400, false, false).x, 5, 'no draft yet: saved value');
store.updateDraft({ unit: 'percent', x: 1, y: 2, width: 3, height: 4 });
assert.equal(hooks.logoBox(400, false, false).width, 3);
store.cancelEdit();

// Overlay mount
const capsule = { props: { appid: 400, apGamepad: false }, forceUpdate() {} };
assert.equal(hooks.capsuleOverlay(capsule).type, Overlay);
assert.equal(hooks.capsuleOverlay(undefined), null);

// Menu: only for the game whose page is open, and only one game.
const items = hooks.libraryMenuItems([{ appid: 400 }], {});
assert.equal(items.length, 2);
assert.deepEqual(plain(items.map((item) => item.props.children[0])), ['Adjust Logo Position', 'Adjust Hero Position']);
items[0].props.onSelected();
assert.equal(store.getEditor().kind, 'logo');
store.cancelEdit();
assert.equal(hooks.libraryMenuItems([{ appid: 500 }], {}), null, 'other games get nothing');
assert.equal(hooks.libraryMenuItems([{ appid: 400 }, { appid: 500 }], {}), null);
assert.equal(hooks.libraryMenuItems(undefined, {}), null);
store.setConfig({ context_menu: false });
assert.equal(hooks.libraryMenuItems([{ appid: 400 }], {}), null, 'setting off');
store.setConfig({ context_menu: true });

// Header right-click menu (Set Custom Background, ...).
const page = (appid, state = {}) => {
  const resets = [];
  return { props: { overview: { appid } }, context: {}, state, OnResetLogoPosition() { resets.push(this); }, resets };
};
const heroItems = hooks.heroMenuItems(page(400));
assert.deepEqual(plain(heroItems.map((item) => item.props.children[0])), ['Adjust Hero Position', 'Reset Hero Position'], "the logo goes through Steam's own row");
heroItems[0].props.onSelected();
assert.equal(store.getEditor().kind, 'hero');
store.cancelEdit();
// Reset Hero Position: only once the hero has been moved; clears it and closes its editor.
store.setHeroOffset(400, 'desktop', { x: 0, y: 25 });
const movedItems = hooks.heroMenuItems(page(400));
assert.deepEqual(plain(movedItems.map((item) => item.props.children[0])), ['Adjust Hero Position', 'Reset Hero Position']);
store.beginEdit('hero', 400, 'desktop');
movedItems[1].props.onSelected();
assert.equal(store.getEditor(), null, 'its editor closes');
assert.deepEqual(plain(store.getHeroOffset(400, 'desktop')), { x: 0, y: 0 });
assert.equal(hooks.heroMenuItems(page(400)).length, 1, 'centered: no reset row');
store.setHeroOffset(400, 'desktop', { x: 10, y: 0 });
const openLogo = hooks.editLogo(page(400));
assert.equal(typeof openLogo, 'function', "Steam's Adjust Logo Position opens ours");
openLogo();
assert.deepEqual(plain([store.getEditor().kind, store.getEditor().appid, store.getEditor().mode]), ['logo', 400, 'desktop']);
store.cancelEdit();
assert.equal(hooks.heroMenuItems(page(500)), null);
assert.equal(hooks.editLogo(page(500)), undefined, 'no header for it: Steam keeps its own');
assert.equal(hooks.heroMenuItems(undefined), null, 'a broken page never throws');
assert.equal(hooks.editLogo(undefined), undefined);
store.setConfig({ context_menu: false });
assert.equal(hooks.heroMenuItems(page(400)), null, 'setting off');
assert.equal(hooks.editLogo(page(400)), undefined, 'setting off: Steam keeps its own');
store.setConfig({ context_menu: true });

// Reset Logo Position: shown for the plugin's position; clears it and Steam's.
assert.equal(hooks.hasLogoPosition(page(400)), true);
assert.equal(hooks.hasLogoPosition(page(500)), false);
const steamCustom = page(400, { customLogoPosition: { pinnedPosition: 'BottomLeft' } });
hooks.resetLogo(steamCustom)();
assert.equal(store.getLogoPosition(400, 'desktop'), null, 'plugin position cleared');
assert.equal(steamCustom.resets.length, 1, "Steam's own position reset too");
assert.equal(hooks.hasLogoPosition(page(400)), false);
const noSteamCustom = page(400);
hooks.resetLogo(noSteamCustom)();
assert.equal(noSteamCustom.resets.length, 0, "Steam's reset only when it has one");
store.setLogoPosition(400, 'desktop', { unit: 'percent', x: 5, y: 6 });

store.unregisterHeader(token);
assert.equal(hooks.libraryMenuItems([{ appid: 400 }], {}), null, 'page closed');
assert.equal(hooks.heroMenuItems(page(400)), null, 'page closed');

// v1.1 still running: hands off Steam entirely.
store.registerHeader({ appid: 400, mode: 'desktop', window: null });
legacy = true;
assert.equal(hooks.logoBox(400, false, false), undefined);
assert.equal(hooks.heroStyle(400, false), undefined);
assert.equal(hooks.capsuleOverlay(capsule), null);
assert.equal(hooks.libraryMenuItems([{ appid: 400 }], {}), null);

console.log('Hook checks passed');
