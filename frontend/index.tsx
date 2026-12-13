// Entry point. The named exports below are what Steam's patched code calls
// through window.PLUGIN_LIST['artwork-and-logo-positioner'] (backend/main.lua).
import { definePlugin, IconsModule, MenuItem } from 'millennium';
import { createStore, type Backend } from './core/store';
import { createOverlay } from './editor/Overlay';
import { createSettingsPage } from './settings/SettingsPage';
import { createHooks } from './steam/hooks';

declare const backend: {
  get_state(): Promise<unknown>;
  set_logo_data(json: string): Promise<unknown>;
  set_hero_offsets(json: string): Promise<unknown>;
  set_settings(json: string): Promise<unknown>;
};

const store = createStore();
const hooks = createHooks(store, { Overlay: createOverlay(store), MenuItem: MenuItem as any });
const SettingsPage = createSettingsPage(store);

export const logoBox = hooks.logoBox;
export const applyLogoBox = hooks.applyLogoBox;
export const heroStyle = hooks.heroStyle;
export const applyHeroStyle = hooks.applyHeroStyle;
export const capsuleOverlay = hooks.capsuleOverlay;
export const libraryMenuItems = hooks.libraryMenuItems;
export const heroMenuItems = hooks.heroMenuItems;
export const hidesNativeLogoEdit = hooks.hidesNativeLogoEdit;
export const hasLogoPosition = hooks.hasLogoPosition;
export const resetLogo = hooks.resetLogo;

const steamBackend: Backend = {
  getState: () => backend.get_state(),
  setLogoData: (json) => backend.set_logo_data(json),
  setHeroOffsets: (json) => backend.set_hero_offsets(json),
  setSettings: (json) => backend.set_settings(json),
};

/** v1.1 registers this global while it runs; 2.0 stays out of its way until it's gone. */
const legacyRuntime = () => typeof (window as any).__ARTWORK_POSITIONER_WINDOW_HOOK__ === 'function';

const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export default definePlugin(() => {
  store.load(steamBackend, browserStorage(), legacyRuntime)
    .catch((error) => console.error('[artwork-positioner] Could not load saved positions', error));
  return {
    title: 'Artwork & Logo Positioner',
    icon: <IconsModule.Image />,
    content: <SettingsPage />,
  };
});
