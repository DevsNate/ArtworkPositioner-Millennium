// Runs backend/main.lua under fengari with an in-memory file system: state
// loading, safe writes, value cleanup, the Hero Position migration, v1.1
// detection, and that v1.1's generated CSS is removed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');
const source = readFileSync(new URL('../../backend/main.lua', import.meta.url), 'utf8');

const state = lauxlib.luaL_newstate();
lualib.luaL_openlibs(state);
const run = (code) => {
  if (lauxlib.luaL_dostring(state, to_luastring(code)) !== lua.LUA_OK) throw Error(to_jsstring(lua.lua_tostring(state, -1)));
  lua.lua_settop(state, 0);
};
const evaluate = (expression) => {
  run(`__out = ${expression}`);
  lua.lua_getglobal(state, to_luastring('__out'));
  const value = lua.lua_isnil(state, -1) ? null : to_jsstring(lua.lua_tostring(state, -1));
  lua.lua_settop(state, 0);
  return value;
};

// json: decode through JSON.parse, encode in Lua (sorted keys, [] for empty).
const pushValue = (L, value) => {
  if (value === null || value === undefined) lua.lua_pushnil(L);
  else if (typeof value === 'boolean') lua.lua_pushboolean(L, value);
  else if (typeof value === 'number') lua.lua_pushnumber(L, value);
  else if (typeof value === 'string') lua.lua_pushstring(L, to_luastring(value));
  else {
    lua.lua_newtable(L);
    const entries = Array.isArray(value) ? value.map((entry, i) => [i + 1, entry]) : Object.entries(value);
    for (const [key, entry] of entries) {
      if (typeof key === 'number') lua.lua_pushinteger(L, key);
      else lua.lua_pushstring(L, to_luastring(key));
      pushValue(L, entry);
      lua.lua_settable(L, -3);
    }
  }
};
lua.lua_pushcfunction(state, (L) => {
  const text = to_jsstring(lauxlib.luaL_checkstring(L, 1)).replace(/^﻿/, '');
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    return lauxlib.luaL_error(L, to_luastring('bad json'));
  }
  pushValue(L, value);
  return 1;
});
lua.lua_setglobal(state, to_luastring('json_decode'));

run(`
files = {}
local function enc(v)
  local t = type(v)
  if t == 'table' then
    if next(v) == nil then return '[]' end
    if #v > 0 then
      local parts = {}
      for _, x in ipairs(v) do parts[#parts+1] = enc(x) end
      return '[' .. table.concat(parts, ',') .. ']'
    end
    local keys = {}
    for k in pairs(v) do keys[#keys+1] = k end
    table.sort(keys, function(a, b) return tostring(a) < tostring(b) end)
    local parts = {}
    for _, k in ipairs(keys) do parts[#parts+1] = string.format('%q', tostring(k)) .. ':' .. enc(v[k]) end
    return '{' .. table.concat(parts, ',') .. '}'
  elseif t == 'string' then return string.format('%q', v)
  elseif t == 'boolean' then return tostring(v)
  elseif t == 'number' then
    if v == math.floor(v) then return string.format('%d', v) end
    return tostring(v)
  else return 'null' end
end
package.preload.json = function() return { encode = enc, decode = json_decode } end
io = { open = function(path, mode)
  if mode == 'rb' then
    if files[path] == nil then return nil end
    return { read = function() return files[path] end, close = function() end }
  end
  if fail_writes then return nil end
  return {
    write = function(_, body) files[path] = body; return not fail_body end,
    close = function() return not fail_close end,
  }
end }
os.remove = function(path) files[path] = nil; return true end
os.rename = function(a, b) if files[a] == nil then return nil end files[b] = files[a]; files[a] = nil; return true end
package.preload.logger = function() return { info = function() end, error = function() end } end
package.preload.millennium = function() return { steam_path = function() return '/steam' end, ready = function() ready = true end } end
package.preload.fs = function() return {
  join = function(...) return table.concat({...}, '/') end,
  parent_path = function(p) return (p:gsub('/[^/]*$', '')) end,
  create_directories = function() return true end,
} end
`);

const setFile = (path, text) => run(`files[${JSON.stringify(path)}] = ${text === null ? 'nil' : JSON.stringify(text)}`);
const getFile = (path) => evaluate(`files[${JSON.stringify(path)}]`);
const call = (name, arg) => evaluate(`${name}(${arg === undefined ? '' : JSON.stringify(arg)})`);

const DIR = '/steam/millennium/plugins/artwork-positioner';
setFile(`${DIR}/offsets.json`, '{"desktop:400":30,"vertical:400":9999,"junk":5,"desktop:500":0}');
setFile('/steam/millennium/plugins/hero-position/offsets.json', '{"desktop:400":1,"desktop:600":-12}');
setFile(`${DIR}/logo-data.json`, '﻿{"version":1,"config":{"show_button":false},"positions":{"400":{"unit":"percent","x":1,"y":2}}}');
setFile(`${DIR}/generated/hero-position.css`, '/* old */');
setFile(`${DIR}/plugin.json`, '{}');
run(`plugin = (function() ${source} end)()`);
run('plugin.on_load()');

assert.equal(evaluate('tostring(ready)'), 'true');
assert.equal(getFile(`${DIR}/generated/hero-position.css`), null, 'old generated CSS removed');
assert.ok(getFile(`${DIR}/.hero-offsets-migrated-v1`));
assert.deepEqual(JSON.parse(getFile(`${DIR}/offsets.json`)), { 'desktop:400': 30, 'desktop:600': -12, 'vertical:400': 600 },
  'migration fills gaps without overwriting, clamps, drops junk and zeros');

// get_state returns everything at once; v1.1's code is detected.
const current = JSON.parse(call('get_state'));
assert.equal(current.ok, true, 'get_state marks a real reply');
assert.equal(current.legacy_code, true);
assert.equal(current.settings_saved, false);
assert.equal(current.logo.positions['400'].x, 1);
assert.equal(current.logo.config.show_button, false);
assert.equal(current.offsets['desktop:600'], -12);

// Migration runs once.
setFile('/steam/millennium/plugins/hero-position/offsets.json', '{"desktop:700":5}');
run('plugin.on_load()');
assert.equal(JSON.parse(getFile(`${DIR}/offsets.json`))['desktop:700'], undefined);

// Writes clean their input and report success.
assert.equal(call('set_hero_offsets', '{"desktop:1":-700,"bad key":3}'), '{"ok":true}');
assert.deepEqual(JSON.parse(getFile(`${DIR}/offsets.json`)), { 'desktop:1': -600 });
assert.equal(call('set_settings', '{"pagePrefs":{"gamePageHeroWidth":"full"}}'), '{"ok":true}');
assert.equal(JSON.parse(getFile(`${DIR}/settings.json`)).pagePrefs.gamePageHeroWidth, 'full');
assert.equal(JSON.parse(call('get_state')).settings_saved, true);
assert.equal(call('set_logo_data', 'not json'), '{"ok":true}', 'bad input saves an empty database rather than crashing');
assert.deepEqual(JSON.parse(getFile(`${DIR}/logo-data.json`)), { config: [], positions: [], version: 1 });
assert.equal(getFile(`${DIR}/offsets.json.tmp`), null, 'no temporary file left behind');
assert.equal(getFile(`${DIR}/offsets.json.previous`), null);

// Failed writes report an error and keep the previous file.
for (const failure of ['fail_writes', 'fail_body', 'fail_close']) {
  run(failure + ' = true');
  assert.equal(call('set_hero_offsets', '{"desktop:2":5}'), '{"error":"write_offsets_failed","ok":false}');
  assert.deepEqual(JSON.parse(getFile(DIR + '/offsets.json')), { 'desktop:1': -600 });
  assert.equal(getFile(DIR + '/offsets.json.tmp'), null);
  run(failure + ' = false');
}

// Without v1.1's code, legacy_code is false.
setFile(`${DIR}/plugin.json`, null);
assert.equal(JSON.parse(call('get_state')).legacy_code, false);

console.log('Backend checks passed');
