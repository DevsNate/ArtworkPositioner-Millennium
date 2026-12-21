-- Artwork & Logo Positioner backend: saved positions on disk, one-time
-- migration, and the serve-time patches that make Steam's own render code ask
-- the plugin where the logo and hero go.
local logger = require("logger")
local millennium = require("millennium")
local fs = require("fs")
local json = require("json")

-- Same folder v1.1 used, so existing data stays where it is.
local PLUGIN_DIR = fs.join(millennium.steam_path(), "millennium", "plugins", "artwork-positioner")
local OFFSETS_FILE = fs.join(PLUGIN_DIR, "offsets.json")
local LOGO_DATA_FILE = fs.join(PLUGIN_DIR, "logo-data.json")
local SETTINGS_FILE = fs.join(PLUGIN_DIR, "settings.json")
local GENERATED_CSS_FILE = fs.join(PLUGIN_DIR, "generated", "hero-position.css")
local LEGACY_HERO_FILE = fs.join(millennium.steam_path(), "millennium", "plugins", "hero-position", "offsets.json")
local MIGRATION_MARKER_FILE = fs.join(PLUGIN_DIR, ".hero-offsets-migrated-v1")
-- v1.1's own code, still in the data folder when it hasn't been removed.
local LEGACY_CODE_FILES = {
    fs.join(PLUGIN_DIR, "plugin.json"),
    fs.join(PLUGIN_DIR, ".millennium", "Dist", "index.js"),
}

local OFFSET_MIN = -600
local OFFSET_MAX = 600

local function read_file(path)
    local file = io.open(path, "rb")
    if not file then return nil end
    local body = file:read("*a")
    file:close()
    return body
end

local function write_file(path, body)
    fs.create_directories(fs.parent_path(path))
    local file = io.open(path, "wb")
    if not file then return false end
    local written = file:write(body)
    local closed = file:close()
    return not not (written and closed)
end

-- Writes through a temporary file so a failed write never leaves a half file.
local function write_file_safely(path, body)
    local temporary = path .. ".tmp"
    local previous = path .. ".previous"

    os.remove(temporary)
    if not write_file(temporary, body) then
        os.remove(temporary)
        return false
    end

    os.remove(previous)
    if read_file(path) then
        if not os.rename(path, previous) then
            os.remove(temporary)
            return false
        end
    end

    if not os.rename(temporary, path) then
        if read_file(previous) then os.rename(previous, path) end
        os.remove(temporary)
        return false
    end

    os.remove(previous)
    return true
end

local function decode_json_object(body)
    if not body or body == "" then return nil end
    body = tostring(body)
    body = string.gsub(body, "^\239\187\191", "")
    local ok, value = pcall(json.decode, body)
    if not ok or type(value) ~= "table" then return nil end
    return value
end

local function is_offset_key(key)
    key = tostring(key or "")
    return string.match(key, "^desktop%-vertical:%d+$")
        or string.match(key, "^vertical:%d+$")
        or string.match(key, "^desktop:%d+$")
        or string.match(key, "^%d+$")
end

local function decode_offsets(body)
    local value = decode_json_object(body) or {}
    local clean = {}
    for key, offset in pairs(value) do
        local number = tonumber(offset)
        if is_offset_key(key) and number then
            number = math.floor(number + 0.5)
            if number < OFFSET_MIN then number = OFFSET_MIN end
            if number > OFFSET_MAX then number = OFFSET_MAX end
            if number ~= 0 then clean[tostring(key)] = number end
        end
    end
    return clean
end

local function decode_logo_data(body)
    local value = decode_json_object(body) or {}
    if type(value.config) ~= "table" then value.config = {} end
    if type(value.positions) ~= "table" then value.positions = {} end
    value.version = 1
    return value
end

local function decode_settings(body)
    local value = decode_json_object(body) or {}
    value.version = 1
    return value
end

local function result(ok, error_code)
    return json.encode({ ok = ok, error = error_code })
end

local function has_legacy_code()
    for _, path in ipairs(LEGACY_CODE_FILES) do
        if read_file(path) then return true end
    end
    return false
end

-- Everything the frontend needs at startup, in one call.
---@ffi
---@return string
function get_state()
    return json.encode({
        ok = true,
        logo = decode_logo_data(read_file(LOGO_DATA_FILE)),
        offsets = decode_offsets(read_file(OFFSETS_FILE)),
        settings = decode_settings(read_file(SETTINGS_FILE)),
        settings_saved = read_file(SETTINGS_FILE) ~= nil,
        legacy_code = has_legacy_code(),
    })
end

---@ffi
---@param data_json string
---@return string
function set_logo_data(data_json)
    local data = decode_logo_data(data_json)
    if not write_file_safely(LOGO_DATA_FILE, json.encode(data)) then
        return result(false, "write_logo_data_failed")
    end
    return result(true, nil)
end

---@ffi
---@param offsets_json string
---@return string
function set_hero_offsets(offsets_json)
    if not write_file_safely(OFFSETS_FILE, json.encode(decode_offsets(offsets_json))) then
        return result(false, "write_offsets_failed")
    end
    return result(true, nil)
end

---@ffi
---@param settings_json string
---@return string
function set_settings(settings_json)
    if not write_file_safely(SETTINGS_FILE, json.encode(decode_settings(settings_json))) then
        return result(false, "write_settings_failed")
    end
    return result(true, nil)
end

-- Hero Position's offsets.json, merged once without overwriting newer values.
local function migrate_legacy_hero_offsets()
    if read_file(MIGRATION_MARKER_FILE) then return end
    local legacy = decode_offsets(read_file(LEGACY_HERO_FILE))
    local current = decode_offsets(read_file(OFFSETS_FILE))
    local changed = false
    for key, offset in pairs(legacy) do
        if current[key] == nil then
            current[key] = offset
            changed = true
        end
    end
    if changed and not write_file_safely(OFFSETS_FILE, json.encode(current)) then
        logger:error("Could not migrate Hero Position offsets")
        return
    end
    write_file(MIGRATION_MARKER_FILE, "migrated\n")
end

local function on_load()
    logger:info("Artwork & Logo Positioner backend loaded")
    migrate_legacy_hero_offsets()
    -- v1.1's generated hero CSS isn't used any more.
    os.remove(GENERATED_CSS_FILE)
    millennium.ready()
end

local function on_unload()
    logger:info("Artwork & Logo Positioner backend unloaded")
end

-- Serve-time hooks --------------------------------------------------------
-- Millennium edits Steam's UI bundle as it is served. Every call is guarded, so
-- Steam renders exactly as stock while the frontend is missing or still loading.
-- Steam serves sp.js today; newer builds split it into chunk~*.js files.
local SELF = [[(window.PLUGIN_LIST&&#{{self}})]]
local BUNDLE = [[(sp|chunk~[0-9a-f]+)\.js]]

local patches = {
    -- Game page: tell the top capsule whether it's in Big Picture.
    {
        file = BUNDLE,
        find = [[fnOnLogoLoaded:this\.OnLogoLoaded,[^{}]{0,200}?appid:this\.props\.overview\.appid,]],
        transforms = {
            {
                match = [[appid:this\.props\.overview\.appid,]],
                replace = [[appid:this.props.overview.appid,apGamepad:!!this.context?.IN_GAMEPADUI,]],
            },
        },
    },
    -- Top capsule: the hero gets its crop, the logo box its geometry, and the
    -- plugin's editor is mounted after Steam's own children.
    {
        file = BUNDLE,
        find = [[\{ref:this\.m_refBackgroundImage,bLowPerfMode:this\.props\.bLowPerfMode,appid:this\.props\.appid,[\s\S]{0,1500}?this\.props\.children,]],
        transforms = {
            {
                match = [[bLowPerfMode:this\.props\.bLowPerfMode,appid:this\.props\.appid,]],
                replace = [[bLowPerfMode:this.props.bLowPerfMode,appid:this.props.appid,apStyle:]] .. SELF .. [[?.heroStyle?.(this.props.appid,this.props.apGamepad),]],
            },
            {
                match = [[\{strLogoImageURL:]],
                replace = [[{apBox:]] .. SELF .. [[?.logoBox?.(this.props.appid,this.props.apGamepad,this.props.editMode),strLogoImageURL:]],
            },
            {
                match = [[this\.props\.children,]],
                replace = [[this.props.children,]] .. SELF .. [[?.capsuleOverlay?.(this),]],
            },
        },
    },
    -- Logo box: Steam's computed left/top/width/height, or the saved geometry.
    {
        file = BUNDLE,
        find = [[\(([\w$]+)\)\{(const|let)\{logoPosition:[\w$]+,strLogoImageURL:[\s\S]{0,400}?\{left:`\$\{[\w$]+\}%`,top:`\$\{[\w$]+\}%`,width:`\$\{[\w$]+\.nWidthPct\}%`,height:`\$\{[\w$]+\.nHeightPct\}%`\}]],
        transforms = {
            {
                match = [[\(([\w$]+)\)(\{(?:const|let)\{logoPosition:[\s\S]*?)(\{left:`\$\{[\w$]+\}%`,top:`\$\{[\w$]+\}%`,width:`\$\{[\w$]+\.nWidthPct\}%`,height:`\$\{[\w$]+\.nHeightPct\}%`\})]],
                replace = [[(\1)\2(]] .. SELF .. [[?.applyLogoBox?.(\1.apBox,\3)??\3)]],
            },
        },
    },
    -- Hero image: the saved crop as object-position.
    {
        file = BUNDLE,
        find = [[rgSources:this\.props\.rgHeaderImages,className:]],
        transforms = {
            {
                match = [[rgSources:this\.props\.rgHeaderImages,className:]],
                replace = [[rgSources:this.props.rgHeaderImages,style:]] .. SELF .. [[?.applyHeroStyle?.(this.props.apStyle),className:]],
            },
        },
    },
    -- Header right-click menu: Steam's "Adjust Logo Position" opens the
    -- plugin's logo editor, "Reset Logo Position" covers both, and
    -- "Adjust Hero Position" goes at the end.
    {
        file = BUNDLE,
        find = [=[ShowContextMenu\([\w$]+\)\{[\s\S]{0,1600}?["`]#CustomArt_ResetLogoPosition["`]\)\}\)\]]=],
        transforms = {
            {
                match = [[onSelected:this\.OnToggleEditMode,]],
                replace = [[onSelected:]] .. SELF .. [[?.editLogo?.(this)??this.OnToggleEditMode,]],
            },
            {
                match = [[([\w$]+)&&this\.state\.customLogoPosition&&\(this\.state\.logoPosition\|\|this\.props\.overview\.BIsModOrShortcut\(\)\)&&]],
                replace = [[\1&&(]] .. SELF .. [[?.hasLogoPosition?.(this)||this.state.customLogoPosition&&(this.state.logoPosition||this.props.overview.BIsModOrShortcut()))&&]],
            },
            {
                match = [[onSelected:this\.OnResetLogoPosition,]],
                replace = [[onSelected:]] .. SELF .. [[?.resetLogo?.(this)??this.OnResetLogoPosition,]],
            },
            {
                match = [=[(["`]#CustomArt_ResetLogoPosition["`]\)\}\))\]]=],
                replace = [[\1,]] .. SELF .. [[?.heroMenuItems?.(this)]] .. "]",
            },
        },
    },
    -- Library context menu: the editors after Manage, on the game's own page.
    {
        file = BUNDLE,
        find = [[![\w$.]+\.BKioskModeLocked\(\)&&this\.BuildManageSubmenu\([\w$]+,[\w$]+,[\w$]+\),]],
        transforms = {
            {
                match = [[(![\w$.]+\.BKioskModeLocked\(\))&&this\.BuildManageSubmenu\(([\w$]+),([\w$]+),([\w$]+)\),]],
                replace = [[\1&&this.BuildManageSubmenu(\2,\3,\4),\1&&]] .. SELF .. [[?.libraryMenuItems?.(\2,this),]],
            },
        },
    },
}

return {
    on_load = on_load,
    on_unload = on_unload,
    patches = patches,
}
