// Loads backend/main.lua with stub modules and returns its serve-time patches,
// plus Millennium's replacement rules, so checks can apply them like Millennium.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

export const PLUGIN_ID = 'artwork-and-logo-positioner';

export function loadPatches(source = readFileSync(new URL('../../../backend/main.lua', import.meta.url), 'utf8')) {
  const state = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(state);
  const script = `
for _, name in ipairs({'logger','millennium','fs','json'}) do
  package.preload[name] = function() return setmetatable({}, {__index=function() return function() return '' end end}) end
end
local plugin = (function() ${source} end)()
local out = {}
for _, p in ipairs(plugin.patches) do
  local t = {}
  for _, x in ipairs(p.transforms) do t[#t+1] = {x.match, x.replace} end
  out[#out+1] = {p.file, p.find, t}
end
patches_out = out`;
  if (lauxlib.luaL_dostring(state, to_luastring(script)) !== lua.LUA_OK) throw Error(to_jsstring(lua.lua_tostring(state, -1)));
  const read = (index) => {
    if (lua.lua_isstring(state, index)) return to_jsstring(lua.lua_tostring(state, index));
    const list = [];
    for (let i = 1; lua.lua_rawgeti(state, index, i) !== lua.LUA_TNIL; i++) {
      list.push(read(lua.lua_gettop(state)));
      lua.lua_pop(state, 1);
    }
    lua.lua_pop(state, 1);
    return list;
  };
  lua.lua_getglobal(state, to_luastring('patches_out'));
  return read(lua.lua_gettop(state)).map(([file, find, transforms]) => ({ file, find, transforms }));
}

// Millennium's expand_self and the Rust-style replacement ($N, $$).
export const replacement = (text, id = PLUGIN_ID) => text
  .replaceAll('#{{self}}', `window.PLUGIN_LIST['${id}']`)
  .replace(/\$|\\(\d)/g, (match, digit) => (digit ? `$${digit}` : '$$$$'));

// Applies one patch: the first `find` match is the region, and each transform
// replaces throughout it. Returns { code, findHits, transformHits }.
export function applyPatch(code, patch, id = PLUGIN_ID) {
  const findHits = [...code.matchAll(new RegExp(patch.find, 'g'))].length;
  const found = new RegExp(patch.find).exec(code);
  if (!found) return { code, findHits, transformHits: [] };
  let region = found[0];
  const transformHits = [];
  for (const [match, replace] of patch.transforms) {
    transformHits.push([...region.matchAll(new RegExp(match, 'g'))].length);
    region = region.replace(new RegExp(match, 'g'), replacement(replace, id));
  }
  return { code: code.slice(0, found.index) + region + code.slice(found.index + found[0].length), findHits, transformHits };
}
