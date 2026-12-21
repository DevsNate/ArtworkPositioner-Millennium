// Keys, geometry, game-page preferences and the store.
import assert from 'node:assert/strict';
import { loadTs } from './lib/load-ts.mjs';

const keys = loadTs('frontend/core/keys.ts');
const geo = loadTs('frontend/core/geometry.ts');
const prefs = loadTs('frontend/core/page-prefs.ts');
const { createStore } = loadTs('frontend/core/store.ts');
const plain = (value) => JSON.parse(JSON.stringify(value));

// Keys stay v1.1-compatible.
assert.equal(keys.logoKey(400, 'desktop'), '400');
assert.equal(keys.logoKey(400, 'bigpicture'), 'bigpicture:400');
assert.equal(keys.heroKey(400, 'desktop', 'horizontal'), 'desktop:400');
assert.equal(keys.heroKey(400, 'desktop', 'vertical'), 'desktop-vertical:400');
assert.equal(keys.heroKey(400, 'bigpicture', 'horizontal'), '400');
assert.equal(keys.heroKey(400, 'bigpicture', 'vertical'), 'vertical:400');
for (const mode of ['desktop', 'bigpicture']) for (const axis of ['horizontal', 'vertical']) {
  assert.deepEqual(plain(keys.parseHeroKey(keys.heroKey(7, mode, axis))), { appid: 7, mode, axis });
}
assert.equal(keys.parseHeroKey('nope:1'), null);
assert.equal(keys.normalizeAppId('0'), null);
assert.equal(keys.modeFromGamepad(true), 'bigpicture');
assert.equal(keys.modeFromGamepad(undefined), 'desktop');

// Geometry: bad saved data is cleaned up or ignored, never thrown on.
assert.equal(geo.normalizePosition(null), null);
assert.equal(geo.normalizePosition({ unit: 'percent', x: NaN, y: 1 }), null);
assert.equal(geo.normalizePosition([1, 2]), null);
assert.deepEqual(plain(geo.normalizePosition({ unit: 'percent', x: 10, y: 20, width: 0, height: -3 })), { unit: 'percent', x: 10, y: 20 });
assert.deepEqual(plain(geo.normalizePosition({ unit: 'percent', x: 9e9, y: -9e9, width: 9e9, height: 0.1 })), { unit: 'percent', x: 200, y: -200, width: 200, height: 1 });
assert.equal(geo.clampOffset(9999), 600);
assert.equal(geo.clampOffset(-9999), -600);
assert.equal(geo.clampOffset('abc'), 0);
assert.equal(geo.clampOffset(12.6), 13);

const stock = { left: '0%', top: '50%', width: '50%', height: '40%' };
assert.deepEqual(plain(geo.logoBoxStyle({ unit: 'percent', x: 5, y: 6 }, stock)), { left: '5%', top: '6%', width: '50%', height: '40%' });
assert.deepEqual(plain(geo.logoBoxStyle({ unit: 'percent', x: 5, y: 6, width: 30, height: 20 }, stock)), { left: '5%', top: '6%', width: '30%', height: '20%' });
assert.equal(geo.heroObjectPosition({ x: 0, y: 0 }), undefined);
assert.equal(geo.heroObjectPosition({ x: 12, y: -4 }), 'calc(50% + 12px) calc(50% - 4px)');
assert.equal(geo.heroObjectPosition({ x: 5000, y: 0 }), 'calc(50% + 600px) calc(50% + 0px)');

const bounds = { width: 1000, height: 500, maxBottomPct: 90 };
const start = { unit: 'percent', x: 10, y: 10, width: 40, height: 20 };
// Moving keeps size and stops at the play bar.
assert.deepEqual(plain(geo.applyLogoDrag(start, 'move', 100, 50, bounds)), { unit: 'percent', x: 20, y: 20, width: 40, height: 20 });
assert.equal(geo.applyLogoDrag(start, 'move', 0, 5000, bounds).y, 70);
const far = geo.applyLogoDrag(start, 'move', -99999, -99999, bounds);
assert.deepEqual([far.x, far.y], [-35, -15], 'a sliver stays on screen (left/top)');
assert.equal(geo.applyLogoDrag(start, 'move', 99999, 0, bounds).x, 95, 'and on the right');
// Resizing keeps the opposite edge; never below 1% / 8px.
const left = geo.applyLogoDrag(start, 'left', 100, 0, bounds);
assert.equal(left.x + left.width, 50);
assert.equal(left.width, 30);
const tiny = geo.applyLogoDrag(start, 'topleft', 5000, 5000, bounds);
assert.equal(tiny.width, 1);
assert.equal(tiny.height, (8 / 500) * 100);
assert.equal(geo.applyLogoDrag(start, 'bottom', 0, 5000, bounds).height, 80);
assert.equal(geo.applyLogoDrag(start, 'move', 10, 10, { width: 0, height: 0, maxBottomPct: 100 }), start);
assert.deepEqual(plain(geo.nudgeLogo(start, 'right', 1, false, bounds)), { unit: 'percent', x: 11, y: 10, width: 40, height: 20 });
assert.equal(geo.nudgeLogo(start, 'right', 1, true, bounds).width, 41);
assert.deepEqual(plain(geo.applyHeroDrag({ x: 10, y: 0 }, 5, -700)), { x: 15, y: -600 });
assert.deepEqual(plain(geo.legacyToPercent([100, -1], start, 1000, 500)), { unit: 'percent', x: 10, y: 10 });
assert.equal(geo.legacyToPercent([-1, -1], start, 1000, 500), null);
assert.equal(geo.legacyToPercent([1, 2], start, 0, 500), null);

// Page preferences: v1.1's old defaults mean "Steam's own".
assert.deepEqual(plain(prefs.normalizePagePrefs({ version: 1, gamePageHeroArea: 28, gamePageHeroHeight: 100 })), { gamePageHeroWidth: 'original', gamePageHeroArea: null, gamePageHeroHeight: null });
assert.deepEqual(plain(prefs.normalizePagePrefs({ version: 2, gamePageHeroWidth: 'full', gamePageHeroArea: 28, gamePageHeroHeight: 500 })), { gamePageHeroWidth: 'full', gamePageHeroArea: 28, gamePageHeroHeight: 140 });
assert.equal(prefs.buildPagePrefsCss(prefs.defaultPagePrefs, { TopCapsule: 'a' }), '');
assert.equal(prefs.buildPagePrefsCss({ gamePageHeroWidth: 'full', gamePageHeroArea: 30, gamePageHeroHeight: null }, null), '');
const css = prefs.buildPagePrefsCss({ gamePageHeroWidth: 'full', gamePageHeroArea: 30, gamePageHeroHeight: 90 },
  { TopCapsule: 'TC', ImgSrc: 'IS', ImgBlur: 'IB', ImgContainer: 'IC', FallbackArt: 'FA', HeaderBackgroundImage: 'HB' });
assert.match(css, /\.TC\.FA \{[\s\S]*height: 30vh/);
assert.match(css, /\.TC \.HB,[\s\S]*height: 90%/);
assert.match(css, /\.IC \.IS \{[\s\S]*width: calc\(100% \+ 128px\)/);

// Store -----------------------------------------------------------------
const fakeBackend = (state = {}) => {
  const writes = { logo: [], hero: [], settings: [] };
  return {
    writes,
    getState: async () => JSON.stringify({ ok: true, ...state }),
    setLogoData: async (json) => (writes.logo.push(JSON.parse(json)), '{"ok":true}'),
    setHeroOffsets: async (json) => (writes.hero.push(JSON.parse(json)), '{"ok":true}'),
    setSettings: async (json) => (writes.settings.push(JSON.parse(json)), '{"ok":true}'),
  };
};

{
  // Disk data loads as-is; corrupt entries are dropped; empty Lua tables ([]) are fine.
  const backend = fakeBackend({
    logo: { config: { context_menu: false, done_button_position: 'nowhere' }, positions: { 400: { unit: 'percent', x: 1, y: 2 }, 'bigpicture:400': [10, 20], junk: { unit: 'percent', x: 1, y: 1 }, 7: { unit: 'percent', x: 'a', y: 1 } } },
    offsets: { 'desktop:400': 30, vertical: 5, 'vertical:400': 9999 },
    settings: [],
    legacy_code: true,
  });
  const store = createStore();
  await store.load(backend, null);
  assert.equal(store.getConfig().context_menu, false);
  assert.equal(store.getConfig().done_button_position, 'bottom_right');
  assert.deepEqual(plain(store.getLogoPosition(400, 'desktop')), { unit: 'percent', x: 1, y: 2 });
  assert.equal(store.getLogoPosition(400, 'bigpicture'), null);
  assert.deepEqual(plain(store.getLegacyLogoPosition(400, 'bigpicture')), [10, 20]);
  assert.equal(store.getLogoPosition(7, 'desktop'), null);
  assert.deepEqual(plain(store.getHeroOffset(400, 'desktop')), { x: 30, y: 0 });
  assert.deepEqual(plain(store.getHeroOffset(400, 'bigpicture')), { x: 0, y: 600 });
  assert.equal(store.hasLegacyCode(), true);
  await store.flush();
  assert.equal(backend.writes.logo.length + backend.writes.hero.length + backend.writes.settings.length, 0, 'loading alone writes nothing');
}

{
  // Browser-storage migration fills only what disk doesn't have, then saves once.
  const local = {
    'artwork-positioner:logo:positions:v1': JSON.stringify({ 400: { unit: 'percent', x: 99, y: 99 }, 500: { unit: 'percent', x: 3, y: 4 } }),
    'luthor112.steam-logo-pos.config': JSON.stringify({ show_button: false }),
    'hero-position:offsets:v1': JSON.stringify({ 'desktop:500': 12 }),
    'artwork-positioner:game-page-hero:settings:v1': JSON.stringify({ version: 2, gamePageHeroWidth: 'full' }),
  };
  const backend = fakeBackend({ logo: { config: {}, positions: { 400: { unit: 'percent', x: 1, y: 2 } } }, offsets: {}, settings: {}, settings_saved: false });
  const store = createStore();
  await store.load(backend, { getItem: (key) => local[key] ?? null });
  assert.equal(store.getLogoPosition(400, 'desktop').x, 1, 'disk wins');
  assert.equal(store.getLogoPosition(500, 'desktop').x, 3);
  assert.equal(store.getConfig().show_button, false);
  assert.equal(store.getHeroOffset(500, 'desktop').x, 12);
  assert.equal(store.getPagePrefs().gamePageHeroWidth, 'full');
  await store.flush();
  assert.equal(backend.writes.logo.length, 1);
  assert.equal(backend.writes.hero.length, 1);
  assert.equal(backend.writes.settings.length, 1);
  assert.deepEqual(backend.writes.hero[0], { 'desktop:500': 12 });
  assert.equal(backend.writes.settings[0].browserMigrated, true, 'the migration is recorded');

  // A position removed after the migration stays removed on the next start,
  // even though the browser still has v1.1's copy.
  const savedLogo = backend.writes.logo.at(-1);
  delete savedLogo.positions[500];
  const next = fakeBackend({ logo: savedLogo, offsets: {}, settings: backend.writes.settings.at(-1), settings_saved: true });
  const restarted = createStore();
  await restarted.load(next, { getItem: (key) => local[key] ?? null });
  assert.equal(restarted.getLogoPosition(500, 'desktop'), null, 'removed position not resurrected');
  await restarted.flush();
  assert.equal(next.writes.logo.length + next.writes.settings.length, 0, 'nothing to save');
}

{
  // Editors only open for a game page on screen; switching away discards the draft.
  const backend = fakeBackend({});
  const store = createStore();
  await store.load(backend, null);
  let renders = 0;
  store.subscribe(() => renders++);
  assert.equal(store.beginEdit('logo', 400, 'desktop'), false);
  const token = store.registerHeader({ appid: 400, mode: 'desktop', window: null });
  assert.equal(store.beginEdit('logo', 400, 'bigpicture'), false, 'wrong mode');
  assert.equal(store.beginEdit('logo', 400, 'desktop'), true);
  store.updateDraft({ unit: 'percent', x: 5, y: 6, width: 7, height: 8 });
  store.unregisterHeader(token);
  assert.equal(store.getEditor(), null, 'leaving the page discards the edit');
  assert.equal(store.getLogoPosition(400, 'desktop'), null, 'and saves nothing');
  assert.ok(renders > 0);

  const again = store.registerHeader({ appid: 400, mode: 'desktop', window: null });
  store.beginEdit('logo', 400, 'desktop');
  store.updateDraft({ unit: 'percent', x: 5, y: 6, width: 7, height: 8 });
  store.commitEdit();
  assert.deepEqual(plain(store.getLogoPosition(400, 'desktop')), { unit: 'percent', x: 5, y: 6, width: 7, height: 8 });
  store.beginEdit('logo', 400, 'desktop');
  store.cancelEdit();
  assert.equal(store.getLogoPosition(400, 'desktop').x, 5, 'cancel keeps the saved value');
  // Reopening starts from the saved geometry, exactly.
  store.beginEdit('logo', 400, 'desktop');
  assert.deepEqual(plain(store.getEditor().draft), { unit: 'percent', x: 5, y: 6, width: 7, height: 8 });
  store.cancelEdit();
  store.beginEdit('logo', 400, 'desktop');
  store.resetEdit();
  assert.equal(store.getLogoPosition(400, 'desktop'), null);

  // Done without a change saves nothing: Steam's own geometry isn't pinned.
  store.beginEdit('logo', 400, 'desktop');
  assert.equal(store.getEditor().draft, null, 'no saved position: the editor reads the screen');
  store.seedDraft({ unit: 'percent', x: 15, y: 20, width: 30, height: 10 });
  assert.equal(store.getEditor().draft.x, 15);
  store.seedDraft({ unit: 'percent', x: 99, y: 99, width: 1, height: 1 });
  assert.equal(store.getEditor().draft.x, 15, 'seeding only fills an empty draft');
  store.commitEdit();
  assert.equal(store.getLogoPosition(400, 'desktop'), null, 'Done with no change saves nothing');
  assert.equal(store.getEditor(), null);
  // A partial (x/y only) saved position is read from the screen instead.
  store.setLogoPosition(400, 'desktop', { unit: 'percent', x: 1, y: 2 });
  store.beginEdit('logo', 400, 'desktop');
  assert.equal(store.getEditor().draft, null);
  store.cancelEdit();
  store.setLogoPosition(400, 'desktop', null);
  store.beginEdit('hero', 400, 'desktop');
  store.commitEdit();
  assert.deepEqual(plain(store.getHeroOffset(400, 'desktop')), { x: 0, y: 0 }, 'hero Done with no change saves nothing');

  store.beginEdit('hero', 400, 'desktop');
  store.updateDraft({ x: 900, y: -20 });
  store.commitEdit();
  assert.deepEqual(plain(store.getHeroOffset(400, 'desktop')), { x: 600, y: -20 });
  store.unregisterHeader(again);
  await store.flush();
  assert.deepEqual(backend.writes.hero.at(-1), { 'desktop:400': 600, 'desktop-vertical:400': -20 });
  assert.equal(backend.writes.logo.at(-1).positions[400], undefined);
}

{
  // An early empty reply (backend still starting) is retried, never taken as
  // "no saved data": the browser copy must not overwrite the real files.
  const local = { 'artwork-positioner:logo:positions:v1': JSON.stringify({ 400: { unit: 'percent', x: 99, y: 99 } }) };
  const disk = { ok: true, logo: { config: { context_menu: false }, positions: { 70: { unit: 'percent', x: 1, y: 2 } } }, offsets: { 'desktop:70': 5 }, settings: { browserMigrated: true }, settings_saved: true };
  const replies = [undefined, '', '{}', 'null', JSON.stringify(disk)];
  const writes = [];
  const flaky = {
    getState: async () => { const next = replies.shift(); if (next === undefined && replies.length === 4) throw new Error('not ready'); return next; },
    setLogoData: async (json) => (writes.push(json), '{"ok":true}'),
    setHeroOffsets: async (json) => (writes.push(json), '{"ok":true}'),
    setSettings: async (json) => (writes.push(json), '{"ok":true}'),
  };
  const store = createStore();
  await store.load(flaky, { getItem: (key) => local[key] ?? null }, undefined, { attempts: 10, delayMs: 0 });
  assert.equal(store.getConfig().context_menu, false, 'disk config kept');
  assert.equal(store.getLogoPosition(400, 'desktop'), null, 'browser copy not re-imported');
  assert.equal(store.getLogoPosition(70, 'desktop').x, 1);
  await store.flush();
  assert.equal(writes.length, 0, 'nothing written');

  // Never a good reply: no data, no editors, and nothing ever written.
  const broken = { getState: async () => '{}', setLogoData: async (json) => (writes.push(json), '{"ok":true}'), setHeroOffsets: async () => '{"ok":true}', setSettings: async (json) => (writes.push(json), '{"ok":true}') };
  const failed = createStore();
  await assert.rejects(failed.load(broken, { getItem: (key) => local[key] ?? null }, undefined, { attempts: 3, delayMs: 0 }));
  assert.equal(failed.loadFailed(), true);
  assert.equal(failed.isLoaded(), false);
  failed.registerHeader({ appid: 400, mode: 'desktop', window: null });
  assert.equal(failed.beginEdit('logo', 400, 'desktop'), false, 'no editing without saved data');
  failed.setLogoPosition(400, 'desktop', { unit: 'percent', x: 1, y: 1 });
  await failed.flush();
  assert.equal(writes.length, 0, 'still nothing written');
}

{
  // Millennium's ffi hands replies over already parsed (objects, not text).
  const disk = { ok: true, logo: { config: { context_menu: false }, positions: { 70: { unit: 'percent', x: 1, y: 2, width: 3, height: 4 } } }, offsets: { 'desktop:70': 5 }, settings: { browserMigrated: true }, settings_saved: true };
  const local = { 'artwork-positioner:logo:positions:v1': JSON.stringify({ 400: { unit: 'percent', x: 99, y: 99 } }) };
  const writes = [];
  const ffi = {
    getState: async () => structuredClone(disk),
    setLogoData: async (json) => (writes.push(JSON.parse(json)), { ok: true }),
    setHeroOffsets: async () => ({ ok: true }),
    setSettings: async () => ({ ok: true }),
  };
  const store = createStore();
  await store.load(ffi, { getItem: (key) => local[key] ?? null }, undefined, { attempts: 2, delayMs: 0 });
  assert.equal(store.getLogoPosition(70, 'desktop').width, 3, 'object reply loads');
  assert.equal(store.getConfig().context_menu, false);
  assert.equal(store.getLogoPosition(400, 'desktop'), null);
  store.setLogoPosition(70, 'desktop', null);
  await store.flush();
  assert.equal(store.lastSaveError(), null, 'object {ok:true} reply is a success');
  assert.equal(writes.at(-1).positions[70], undefined);
}

{
  // A failed save is reported, not thrown.
  const backend = fakeBackend({});
  backend.setHeroOffsets = async () => '{"ok":false,"error":"write_offsets_failed"}';
  const store = createStore();
  await store.load(backend, null);
  store.setHeroOffset(1, 'desktop', { x: 5 });
  await store.flush();
  assert.equal(store.lastSaveError(), 'write_offsets_failed');
  store.setPagePrefs({ gamePageHeroWidth: 'full' });
  await store.flush();
  assert.equal(store.lastSaveError(), 'write_offsets_failed', 'saving settings cannot clear a hero failure');
  let updates = 0;
  const unsubscribe = store.subscribe(() => updates++);
  backend.setHeroOffsets = async () => ({ ok: true });
  store.setHeroOffset(1, 'desktop', { x: 8 });
  const beforeSuccess = updates;
  await store.flush();
  assert.equal(store.lastSaveError(), null);
  assert.ok(updates > beforeSuccess, 'settings is notified when the failed file is saved');
  unsubscribe();
}

{
  const store = createStore();
  await store.load(fakeBackend({}), null);
  assert.equal(store.importLogoData('not json'), false);
  assert.equal(store.importLogoData(JSON.stringify({ positions: { 9: { unit: 'percent', x: 1, y: 1 } } })), true);
  assert.equal(store.getLogoPosition(9, 'desktop').x, 1);
  assert.match(store.exportLogoData(), /"9"/);
}

console.log('Core checks passed');
