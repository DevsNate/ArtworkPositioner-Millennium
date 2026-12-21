// The plugin's single source of state. Steam's patched components read from it
// while they render; the overlay subscribes and re-renders Steam's header when
// something changes. Disk (through the backend) is the only persistent copy.
import { clampOffset, normalizePosition, type FullPosition, type HeroOffset, type LegacyPosition, type PercentPosition } from './geometry';
import { heroKey, logoKey, parseHeroKey, type Mode } from './keys';
import { defaultPagePrefs, normalizePagePrefs, type PagePrefs } from './page-prefs';

export type DoneButtonPosition =
  | 'top_left' | 'top_middle' | 'top_right'
  | 'middle_left' | 'middle_right'
  | 'bottom_left' | 'bottom_middle' | 'bottom_right';

export const DONE_BUTTON_POSITIONS: Array<{ data: DoneButtonPosition; label: string }> = [
  { data: 'top_left', label: 'Top Left' },
  { data: 'top_middle', label: 'Top Middle' },
  { data: 'top_right', label: 'Top Right' },
  { data: 'middle_left', label: 'Middle Left' },
  { data: 'middle_right', label: 'Middle Right' },
  { data: 'bottom_left', label: 'Bottom Left' },
  { data: 'bottom_middle', label: 'Bottom Middle' },
  { data: 'bottom_right', label: 'Bottom Right' },
];

export type LogoConfig = {
  context_menu: boolean;
  show_button: boolean;
  done_button_position: DoneButtonPosition;
};

export const defaultLogoConfig: LogoConfig = { context_menu: true, show_button: true, done_button_position: 'bottom_right' };

export type HookName = 'mode' | 'logoBox' | 'applyLogoBox' | 'heroStyle' | 'applyHeroStyle' | 'overlay' | 'menu' | 'heroMenu';
export const HOOK_LABELS: Record<HookName, string> = {
  mode: 'Desktop / Big Picture detection',
  logoBox: 'Logo position',
  applyLogoBox: 'Logo drawing',
  heroStyle: 'Hero position',
  applyHeroStyle: 'Hero drawing',
  overlay: 'On-page editor',
  menu: 'Game menu (cog)',
  heroMenu: 'Header right-click menu',
};

export type EditorKind = 'logo' | 'hero';
export type Editor =
  | { kind: 'logo'; appid: number; mode: Mode; draft: FullPosition | null; changed: boolean }
  | { kind: 'hero'; appid: number; mode: Mode; draft: HeroOffset; changed: boolean };

export type Header = { appid: number; mode: Mode; window: Window | null };

export type Backend = {
  // Replies are JSON; Millennium's ffi delivers them parsed, tests as text.
  getState(): Promise<unknown>;
  setLogoData(json: string): Promise<unknown>;
  setHeroOffsets(json: string): Promise<unknown>;
  setSettings(json: string): Promise<unknown>;
};

/** Read-only view of browser storage, for the one-time migration. */
export type LegacyStorage = { getItem(key: string): string | null };

type Positions = Record<string, PercentPosition | LegacyPosition>;

export const LEGACY_KEYS = {
  logoConfig: ['artwork-positioner:logo:config:v1', 'luthor112.steam-logo-pos.config'],
  logoPositions: ['artwork-positioner:logo:positions:v1', 'luthor112.steam-logo-pos.posdb'],
  heroOffsets: ['artwork-positioner:hero:offsets:v1', 'hero-position:offsets:v1'],
  pagePrefs: ['artwork-positioner:game-page-hero:settings:v1'],
};

export type LoadRetry = { attempts: number; delayMs: number };
const DEFAULT_RETRY: LoadRetry = { attempts: 20, delayMs: 500 };

/**
 * A JSON object from a string, or the object itself: Millennium's ffi hands
 * the backend's JSON replies over already parsed, browser storage as text.
 */
const parseObject = (value: unknown): Record<string, unknown> | null => {
  let parsed = value;
  if (typeof value === 'string') {
    if (!value) return null;
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
};

const normalizeConfig = (value: unknown): LogoConfig => {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const positions = DONE_BUTTON_POSITIONS.map(({ data }) => data as string);
  return {
    context_menu: typeof raw.context_menu === 'boolean' ? raw.context_menu : defaultLogoConfig.context_menu,
    show_button: typeof raw.show_button === 'boolean' ? raw.show_button : defaultLogoConfig.show_button,
    done_button_position: positions.includes(raw.done_button_position as string)
      ? (raw.done_button_position as DoneButtonPosition)
      : defaultLogoConfig.done_button_position,
  };
};

const normalizePositions = (value: unknown): Positions => {
  const out: Positions = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!/^(bigpicture:)?\d+$/.test(key)) continue;
    if (Array.isArray(entry)) {
      if (entry.length >= 2) out[key] = entry.map(Number);
      continue;
    }
    const position = normalizePosition(entry);
    if (position) out[key] = position;
  }
  return out;
};

const normalizeOffsets = (value: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const parsed = parseHeroKey(key);
    const offset = clampOffset(raw);
    if (parsed && offset !== 0) out[heroKey(parsed.appid, parsed.mode, parsed.axis)] = offset;
  }
  return out;
};

export function createStore() {
  let config: LogoConfig = { ...defaultLogoConfig };
  let positions: Positions = {};
  let offsets: Record<string, number> = {};
  let pagePrefs: PagePrefs = { ...defaultPagePrefs };
  let legacyCode = false;
  let legacyRuntime = () => false;
  let loaded = false;
  let editor: Editor | null = null;
  let backend: Backend | null = null;
  const headers = new Map<number, Header>();
  let nextHeader = 1;
  const health = new Set<HookName>();
  const listeners = new Set<() => void>();
  let version = 0;
  let browserMigrated = false;
  let loadFailed = false;
  type SaveKind = 'logo' | 'hero' | 'settings';
  const pendingSaves = new Set<SaveKind>();
  let saveQueued = false;
  let saveChain: Promise<void> = Promise.resolve();
  const saveErrors = new Map<SaveKind, string>();

  const emit = () => {
    version++;
    listeners.forEach((listener) => {
      try {
        listener();
      } catch (error) {
        console.error('[artwork-positioner] listener failed', error);
      }
    });
  };

  const save = (what: SaveKind) => {
    pendingSaves.add(what);
    if (saveQueued || !backend) return;
    saveQueued = true;
    queueMicrotask(() => {
      saveQueued = false;
      const batch = [...pendingSaves];
      pendingSaves.clear();
      const target = backend;
      if (!target) return;
      saveChain = saveChain.then(async () => {
        for (const kind of batch) {
          try {
            let result: unknown;
            if (kind === 'logo') result = await target.setLogoData(JSON.stringify({ version: 1, config, positions }));
            else if (kind === 'hero') result = await target.setHeroOffsets(JSON.stringify(offsets));
            else result = await target.setSettings(JSON.stringify({ version: 1, pagePrefs, browserMigrated }));
            const response = parseObject(result);
            if (!response?.ok) throw new Error(String(response?.error ?? 'save_failed'));
            if (saveErrors.delete(kind)) emit();
          } catch (error) {
            saveErrors.set(kind, String((error as Error)?.message ?? error));
            console.error('[artwork-positioner] Could not save', error);
            emit();
          }
        }
      });
    });
  };

  const store = {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getVersion: () => version,
    isLoaded: () => loaded,
    /** The saved data couldn't be read: nothing is shown or written this session. */
    loadFailed: () => loadFailed,
    /** Resolves once queued writes have reached the backend (tests, unload). */
    flush: async () => {
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      await saveChain;
    },
    lastSaveError: () => [...saveErrors.values()].join(', ') || null,

    /**
     * Loads disk state, then migrates anything still only in browser storage
     * (v1.1 and the original plugins) and writes it to disk once.
     */
    async load(target: Backend, storage: LegacyStorage | null, isLegacyRuntime: () => boolean = () => false, retry: LoadRetry = DEFAULT_RETRY) {
      legacyRuntime = isLegacyRuntime;
      // Only a reply the backend marked ok counts: early in Steam's start the
      // call can come back empty, and treating that as "no saved data" would
      // let the browser-storage migration overwrite the real files.
      let state: Record<string, unknown> | null = null;
      let attempt = 0;
      for (; attempt < retry.attempts && !state; attempt++) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, retry.delayMs));
        try {
          const reply = parseObject(await target.getState());
          if (reply?.ok === true) state = reply;
        } catch {
          // Backend not ready yet; try again.
        }
      }
      if (!state) {
        loadFailed = true;
        emit();
        throw new Error('saved_data_unavailable');
      }
      if (attempt > 1) console.info(`[artwork-positioner] Saved data read on try ${attempt}`);
      backend = target;
      const logo = (state.logo ?? {}) as Record<string, unknown>;
      const settings = (state.settings ?? {}) as Record<string, unknown>;
      config = normalizeConfig(logo.config);
      positions = normalizePositions(logo.positions);
      offsets = normalizeOffsets(state.offsets);
      pagePrefs = normalizePagePrefs(settings.pagePrefs);
      legacyCode = state.legacy_code === true;
      browserMigrated = settings.browserMigrated === true;

      // v1.1's browser storage is read once; after that, disk is the only
      // record, so a position removed later doesn't come back on restart.
      if (storage && !browserMigrated) {
        browserMigrated = true;
        save('settings');
        const read = (keys: string[]) => keys.map((key) => parseObject(storage.getItem(key))).find(Boolean) ?? null;
        const savedLogo = logo.config && Object.keys(logo.config as object).length > 0;
        const browserConfig = read(LEGACY_KEYS.logoConfig);
        if (!savedLogo && browserConfig) {
          config = normalizeConfig(browserConfig);
          save('logo');
        }
        const browserPositions = normalizePositions(read(LEGACY_KEYS.logoPositions));
        for (const [key, value] of Object.entries(browserPositions)) {
          if (!(key in positions)) {
            positions[key] = value;
            save('logo');
          }
        }
        const browserOffsets = normalizeOffsets(read(LEGACY_KEYS.heroOffsets));
        for (const [key, value] of Object.entries(browserOffsets)) {
          if (!(key in offsets)) {
            offsets[key] = value;
            save('hero');
          }
        }
        const browserPrefs = read(LEGACY_KEYS.pagePrefs);
        if (state.settings_saved !== true && browserPrefs) {
          pagePrefs = normalizePagePrefs(browserPrefs);
          save('settings');
        }
      }
      loaded = true;
      emit();
    },

    /** The rewrite stands down while the legacy v1.1 plugin is running. */
    standingDown: () => legacyRuntime(),
    hasLegacyCode: () => legacyCode,

    // Hook health ---------------------------------------------------------
    markHook(name: HookName) {
      if (health.has(name)) return;
      health.add(name);
      // Health only shows in settings; no re-render of Steam is needed.
      version++;
      listeners.forEach((listener) => listener());
    },
    hookSeen: (name: HookName) => health.has(name),

    // Saved values --------------------------------------------------------
    getConfig: () => config,
    setConfig(patch: Partial<LogoConfig>) {
      config = normalizeConfig({ ...config, ...patch });
      save('logo');
      emit();
    },
    getPagePrefs: () => pagePrefs,
    setPagePrefs(patch: Partial<PagePrefs>) {
      pagePrefs = normalizePagePrefs({ ...pagePrefs, ...patch, version: 3 });
      save('settings');
      emit();
    },

    getLogoPosition(appid: number, mode: Mode): PercentPosition | null {
      const value = positions[logoKey(appid, mode)];
      return value && !Array.isArray(value) ? value : null;
    },
    getLegacyLogoPosition(appid: number, mode: Mode): LegacyPosition | null {
      const value = positions[logoKey(appid, mode)];
      return Array.isArray(value) ? value : null;
    },
    setLogoPosition(appid: number, mode: Mode, position: PercentPosition | null) {
      const key = logoKey(appid, mode);
      const clean = position ? normalizePosition(position) : null;
      if (clean) positions[key] = clean;
      else delete positions[key];
      save('logo');
      emit();
    },

    getHeroOffset(appid: number, mode: Mode): HeroOffset {
      return {
        x: offsets[heroKey(appid, mode, 'horizontal')] ?? 0,
        y: offsets[heroKey(appid, mode, 'vertical')] ?? 0,
      };
    },
    setHeroOffset(appid: number, mode: Mode, offset: Partial<HeroOffset>) {
      const set = (axis: 'horizontal' | 'vertical', value: number | undefined) => {
        if (value === undefined) return;
        const key = heroKey(appid, mode, axis);
        const clean = clampOffset(value);
        if (clean === 0) delete offsets[key];
        else offsets[key] = clean;
      };
      set('horizontal', offset.x);
      set('vertical', offset.y);
      save('hero');
      emit();
    },

    /** Positions only, the same file format v1.1 imports and exports. */
    exportLogoData: () => JSON.stringify(positions),
    /** Replaces the logo database from an export. Returns false for unusable input. */
    importLogoData(text: string): boolean {
      const data = parseObject(text);
      if (!data) return false;
      const source = data.positions && typeof data.positions === 'object' ? data.positions : data;
      positions = normalizePositions(source);
      if (data.config) config = normalizeConfig(data.config);
      save('logo');
      emit();
      return true;
    },

    // Game pages on screen -------------------------------------------------
    registerHeader(header: Header): number {
      const token = nextHeader++;
      headers.set(token, header);
      emit();
      return token;
    },
    unregisterHeader(token: number) {
      const header = headers.get(token);
      headers.delete(token);
      // An editor whose game page went away is discarded, never saved elsewhere.
      if (header && editor && editor.appid === header.appid && editor.mode === header.mode
        && !store.findHeader(header.appid, header.mode)) {
        editor = null;
      }
      emit();
    },
    findHeader(appid: number, mode?: Mode, win?: Window | null): Header | null {
      for (const header of headers.values()) {
        if (header.appid !== appid) continue;
        if (mode && header.mode !== mode) continue;
        if (win && header.window && header.window !== win) continue;
        return header;
      }
      return null;
    },
    openHeaders: (): Header[] => [...headers.values()],

    // Editor --------------------------------------------------------------
    getEditor: () => editor,
    /** Opens an editor for a game whose page is on screen. Returns false otherwise. */
    beginEdit(kind: EditorKind, appid: number, mode: Mode): boolean {
      if (!loaded || !store.findHeader(appid, mode)) return false;
      const saved = kind === 'logo' ? store.getLogoPosition(appid, mode) : null;
      editor = kind === 'logo'
        ? { kind, appid, mode, draft: isFull(saved) ? { ...saved } : null, changed: false }
        : { kind, appid, mode, draft: store.getHeroOffset(appid, mode), changed: false };
      emit();
      return true;
    },
    updateDraft(draft: FullPosition | HeroOffset) {
      if (!editor) return;
      editor = editor.kind === 'logo'
        ? { ...editor, draft: draft as FullPosition, changed: true }
        : { ...editor, draft: { x: clampOffset((draft as HeroOffset).x), y: clampOffset((draft as HeroOffset).y) }, changed: true };
      emit();
    },
    /** The logo's on-screen geometry as the starting draft; not a change by itself. */
    seedDraft(draft: FullPosition) {
      if (editor?.kind !== 'logo' || editor.draft) return;
      editor = { ...editor, draft };
      emit();
    },
    commitEdit() {
      const current = editor;
      editor = null;
      if (!current?.changed) emit();
      else if (current.kind === 'logo' && current.draft) store.setLogoPosition(current.appid, current.mode, current.draft);
      else if (current.kind === 'hero') store.setHeroOffset(current.appid, current.mode, current.draft);
      else emit();
    },
    cancelEdit() {
      editor = null;
      emit();
    },
    /** Clears the saved value for the game being edited and closes the editor. */
    resetEdit() {
      const current = editor;
      editor = null;
      if (current?.kind === 'logo') store.setLogoPosition(current.appid, current.mode, null);
      else if (current?.kind === 'hero') store.setHeroOffset(current.appid, current.mode, { x: 0, y: 0 });
      else emit();
    },
  };
  return store;
}

function isFull(position: PercentPosition | null | undefined): position is FullPosition {
  return !!position && [position.x, position.y, position.width, position.height].every((value) => typeof value === 'number' && Number.isFinite(value));
}

export type Store = ReturnType<typeof createStore>;
