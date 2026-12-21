// Applies backend/main.lua's serve-time patches to every installed Steam UI
// bundle that holds the patched code (sp.js today, chunk~*.js in newer builds)
// and checks each hook lands exactly once, the result parses, and the guards
// fall back to stock. Set STEAM_PATH if Steam isn't in the default folder.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const parses = (code, name) => {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
  return file.parseDiagnostics.length === 0;
};
import { applyPatch, loadPatches } from './lib/lua-patches.mjs';

const patches = loadPatches();
assert.equal(patches.length, 6, 'six serve-time hooks');

// Guards: stock value when PLUGIN_LIST is missing, empty, lacks the function,
// or the function returns nothing.
const SELF = "(window.PLUGIN_LIST&&window.PLUGIN_LIST['artwork-and-logo-positioner'])";
const stock = { left: '1%' };
const guard = new Function('window', 'stock', `return ${SELF}?.applyLogoBox?.(undefined,stock)??stock;`);
assert.equal(guard({}, stock), stock);
assert.equal(guard({ PLUGIN_LIST: {} }, stock), stock);
assert.equal(guard({ PLUGIN_LIST: { 'artwork-and-logo-positioner': {} } }, stock), stock);
assert.equal(guard({ PLUGIN_LIST: { 'artwork-and-logo-positioner': { applyLogoBox: () => undefined } } }, stock), stock);
const style = new Function('window', `return ${SELF}?.applyHeroStyle?.({objectPosition:'x'});`);
assert.equal(style({}), undefined);
// Header menu: without the plugin, Steam's items behave exactly as stock.
const edit = new Function('window', 'stock', `return ${SELF}?.editLogo?.(this)??stock;`);
assert.equal(edit({}, 'stock'), 'stock', "Steam's Adjust Logo Position works without the plugin");
assert.equal(edit({ PLUGIN_LIST: { 'artwork-and-logo-positioner': { editLogo: () => undefined } } }, 'stock'), 'stock');
const reset = new Function('window', 'stock', `return ${SELF}?.resetLogo?.(this)??stock;`);
assert.equal(reset({}, 'stock'), 'stock');
assert.equal(reset({ PLUGIN_LIST: { 'artwork-and-logo-positioner': { resetLogo: () => undefined } } }, 'stock'), 'stock');
const shows = new Function('window', 'custom', `return !!(${SELF}?.hasLogoPosition?.(this)||custom);`);
assert.equal(shows({}, false), false);
assert.equal(shows({}, true), true);
console.log('Serve patch guards fall back to stock');

const steam = process.env.STEAM_PATH ?? 'C:/Program Files (x86)/Steam';
const ui = join(steam, 'steamui');
if (!existsSync(ui)) {
  console.log(`Serve patch check against Steam skipped: no ${ui}.`);
  process.exit(0);
}

const bundles = readdirSync(ui)
  .filter((name) => /^(sp|chunk~[0-9a-f]+)\.js$/.test(name))
  .filter((name) => readFileSync(join(ui, name), 'utf8').includes('BuildManageSubmenu('));
assert.ok(bundles.length > 0, 'an installed bundle holds the game page code');

// SteamGridDB patches the same menu line; both plugins must land in either order.
const sgdbMenu = {
  find: String.raw`![\w$]+(?:\.[\w$]+)*\.BKioskModeLocked\(\)&&[^,;]*?this\.BuildManageSubmenu\([\w$]+,[\w$]+,[\w$]+\)(?:,[\w$]+\))?,`,
  transforms: [[String.raw`(![\w$]+(?:\.[\w$]+)*\.BKioskModeLocked\(\))&&([^,;]*?this\.BuildManageSubmenu\(([\w$]+),[\w$]+,[\w$]+\)(?:,[\w$]+\))?),`,
    String.raw`\1&&\2,\1&&(window.PLUGIN_LIST&&#{{self}})?.libraryMenuItem?.(\3),`]],
};

for (const name of bundles) {
  const original = readFileSync(join(ui, name), 'utf8');
  let code = original;
  for (const patch of patches) {
    assert.ok(new RegExp(patch.file).test(`https://steamloopback.host/${name}`), `${patch.file} must select ${name}`);
    const applied = applyPatch(code, patch);
    assert.equal(applied.findHits, 1, `${name}: find must match once: ${patch.find}`);
    applied.transformHits.forEach((hits, i) => assert.equal(hits, 1, `${name}: transform ${i} must match once: ${patch.transforms[i][0]}`));
    code = applied.code;
  }
  assert.ok(parses(code, name), `${name}: patched bundle must still parse`);

  assert.ok(code.includes('apGamepad:!!this.context?.IN_GAMEPADUI,'), `${name}: game page passes the mode`);
  assert.ok(code.includes(`apStyle:${SELF}?.heroStyle?.(this.props.appid,this.props.apGamepad),`), `${name}: hero crop prop`);
  assert.ok(code.includes(`{apBox:${SELF}?.logoBox?.(this.props.appid,this.props.apGamepad,this.props.editMode),strLogoImageURL:`), `${name}: logo box prop`);
  assert.ok(code.includes(`this.props.children,${SELF}?.capsuleOverlay?.(this),`), `${name}: editor mount`);
  assert.match(code, /\(([\w$]+)\)\{(?:const|let)\{logoPosition:[\s\S]{0,400}?\(\(window\.PLUGIN_LIST&&window\.PLUGIN_LIST\['artwork-and-logo-positioner'\]\)\?\.applyLogoBox\?\.\(\1\.apBox,\{left:/, `${name}: logo geometry`);
  assert.ok(code.includes(`style:${SELF}?.applyHeroStyle?.(this.props.apStyle),className:`), `${name}: hero style`);
  assert.match(code, /&&this\.BuildManageSubmenu\(([\w$]+),[\w$]+,[\w$]+\),![\w$.]+\.BKioskModeLocked\(\)&&\(window\.PLUGIN_LIST&&window\.PLUGIN_LIST\['artwork-and-logo-positioner'\]\)\?\.libraryMenuItems\?\.\(\1,this\),/, `${name}: menu items`);

  assert.ok(code.includes(`&&!this.state.bEditMode&&(0,`) && code.includes(`onSelected:${SELF}?.editLogo?.(this)??this.OnToggleEditMode,`), `${name}: Adjust Logo Position opens ours`);
  assert.ok(code.includes(`&&(${SELF}?.hasLogoPosition?.(this)||this.state.customLogoPosition&&(this.state.logoPosition||this.props.overview.BIsModOrShortcut()))&&`), `${name}: reset shows for plugin positions`);
  assert.ok(code.includes(`onSelected:${SELF}?.resetLogo?.(this)??this.OnResetLogoPosition,`), `${name}: reset clears both`);
  assert.ok(/["`]#CustomArt_ResetLogoPosition["`]\)\}\),/.test(code) &&code.includes(`,${SELF}?.heroMenuItems?.(this)]`), `${name}: header menu items`);

  // Coexistence with SteamGridDB's menu patch, in both orders (where its
  // pattern matches this build at all).
  const menu = patches[5];
  const sgdbMatches = applyPatch(original, sgdbMenu, 'steamgriddb').findHits === 1;
  if (!sgdbMatches) console.log(`${name}: SteamGridDB's menu pattern doesn't match this build; coexistence not checked`);
  if (sgdbMatches) for (const order of [[[sgdbMenu, 'steamgriddb'], [menu]], [[menu], [sgdbMenu, 'steamgriddb']]]) {
    let both = original;
    for (const [patch, id] of order) {
      const applied = applyPatch(both, patch, id);
      assert.equal(applied.findHits, 1, `${name}: menu find still matches once after the other plugin`);
      both = applied.code;
    }
    assert.ok(both.includes("window.PLUGIN_LIST['steamgriddb'])?.libraryMenuItem?.("), `${name}: SteamGridDB item kept`);
    assert.ok(both.includes(`${SELF}?.libraryMenuItems?.(`), `${name}: our items kept`);
    assert.ok(parses(both, name));
  }
  console.log(`Serve patches apply to ${name}`);
}
