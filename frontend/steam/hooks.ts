// The functions Steam's patched render code calls (backend/main.lua patches).
// They run inside Steam's own renders, so none of them may ever throw: each
// falls back to what Steam would have drawn anyway.
import { createElement, type ComponentType, type ReactNode } from 'react';
import { heroObjectPosition, logoBoxStyle, type BoxStyle, type PercentPosition } from '../core/geometry';
import { modeFromGamepad, normalizeAppId, type Mode } from '../core/keys';
import type { HookName, Store } from '../core/store';

/** Steam's top-capsule component instance, as passed by the editor-mount patch. */
export type Capsule = {
  props: { appid?: unknown; apGamepad?: unknown; editMode?: unknown };
  forceUpdate(): void;
};

/** Steam's game page component, as passed by the header-menu patch. */
export type GamePage = {
  props?: { overview?: { appid?: unknown } };
  context?: { IN_GAMEPADUI?: unknown } | null;
  state?: { customLogoPosition?: unknown };
  OnResetLogoPosition?: () => void;
};

export type HookDeps = {
  Overlay: ComponentType<{ capsule: Capsule }>;
  MenuItem: ComponentType<{ onSelected: () => void; children?: ReactNode }>;
};

export function createHooks(store: Store, deps: HookDeps) {
  const safe = <A extends unknown[], T>(name: HookName, fallback: (...args: any[]) => T, body: (...args: A) => T) => (...args: A): T => {
    try {
      store.markHook(name);
      return body(...args);
    } catch (error) {
      console.error(`[artwork-positioner] ${name} hook failed`, error);
      return fallback(...args);
    }
  };

  const nativeEditing = new Set<string>();

  /** Saved (or in-progress) logo geometry for the capsule's game, if any. */
  const logoBox = safe('logoBox', () => undefined, (appid: unknown, gamepad: unknown, editMode: unknown): PercentPosition | undefined => {
    if (gamepad !== undefined) store.markHook('mode');
    const id = normalizeAppId(appid);
    if (!id || store.standingDown()) return undefined;
    const mode = modeFromGamepad(gamepad);
    // Steam's own "Adjust Logo Position" (offered when the plugin's items are
    // off) draws Steam's geometry while open; finishing it saves Steam's
    // position, which then replaces the plugin's. Seen here because Steam
    // renders the capsule on both edges; the change waits for the render to end.
    const nativeKey = `${id}:${mode}`;
    if (editMode) {
      nativeEditing.add(nativeKey);
      return undefined;
    }
    if (nativeEditing.delete(nativeKey)) {
      queueMicrotask(() => {
        if (store.getLogoPosition(id, mode)) store.setLogoPosition(id, mode, null);
      });
      return undefined;
    }
    const editor = store.getEditor();
    if (editor?.kind === 'logo' && editor.appid === id && editor.mode === mode && editor.draft) return editor.draft;
    return store.getLogoPosition(id, mode) ?? undefined;
  });

  const applyLogoBox = safe('applyLogoBox', (_box: unknown, stock: BoxStyle) => stock, (box: PercentPosition | undefined, stock: BoxStyle) =>
    (box ? logoBoxStyle(box, stock) : stock));

  const heroStyle = safe('heroStyle', () => undefined, (appid: unknown, gamepad: unknown) => {
    const id = normalizeAppId(appid);
    if (!id || store.standingDown()) return undefined;
    const mode = modeFromGamepad(gamepad);
    const editor = store.getEditor();
    const offset = editor?.kind === 'hero' && editor.appid === id && editor.mode === mode ? editor.draft : store.getHeroOffset(id, mode);
    const objectPosition = heroObjectPosition(offset);
    // The custom property lets the overlay's stylesheet beat a theme's !important.
    return objectPosition ? { objectPosition, '--ap-hero-position': objectPosition } : undefined;
  });

  const applyHeroStyle = safe('applyHeroStyle', () => undefined, (style: { objectPosition: string; '--ap-hero-position': string } | undefined) => style);

  const capsuleOverlay = safe('overlay', () => null, (capsule: Capsule) => {
    if (!capsule?.props || store.standingDown()) return null;
    return createElement(deps.Overlay, { key: 'artwork-positioner-overlay', capsule });
  });

  /** The game's open header, when the plugin's menu items should be offered for it. */
  const menuHeader = (appid: number | null, win: Window | null) => {
    if (!appid || !store.isLoaded() || !store.getConfig().context_menu || store.standingDown()) return null;
    return store.findHeader(appid, undefined, win);
  };

  const menuItems = (appid: number, mode: Mode) => {
    const { MenuItem } = deps;
    return {
      logo: createElement(MenuItem, { key: 'artwork-positioner-logo', onSelected: () => store.beginEdit('logo', appid, mode) }, 'Adjust Logo Position'),
      hero: createElement(MenuItem, { key: 'artwork-positioner-hero', onSelected: () => store.beginEdit('hero', appid, mode) }, 'Adjust Hero Position'),
    };
  };

  /** The editors after Manage, only for a game whose page is open. */
  const libraryMenuItems = safe('menu', () => null, (apps: Array<{ appid?: unknown }> | undefined, menu?: unknown) => {
    if (!Array.isArray(apps) || apps.length !== 1) return null;
    const appid = normalizeAppId(apps[0]?.appid);
    const header = menuHeader(appid, menuWindow(menu));
    if (!header || !appid) return null;
    const { logo, hero } = menuItems(appid, header.mode);
    return [logo, hero];
  });

  // The header's right-click menu (Set Custom Background, ...). Steam builds it
  // on the game page itself, so the page is always open.
  const pageAppId = (page: GamePage) => normalizeAppId(page?.props?.overview?.appid);
  const pageMode = (page: GamePage): Mode => modeFromGamepad(!!page?.context?.IN_GAMEPADUI);

  /** "Adjust Hero Position", and "Reset Hero Position" when it has been moved, at the end of the header menu. */
  const heroMenuItems = safe('heroMenu', () => null, (page: GamePage) => {
    const appid = pageAppId(page);
    const header = menuHeader(appid, null);
    if (!header || !appid) return null;
    const mode = header.mode;
    const items = [menuItems(appid, mode).hero];
    const offset = store.getHeroOffset(appid, mode);
    if (offset.x !== 0 || offset.y !== 0) {
      items.push(createElement(deps.MenuItem, {
        key: 'artwork-positioner-hero-reset',
        onSelected: () => {
          const editor = store.getEditor();
          if (editor?.kind === 'hero' && editor.appid === appid && editor.mode === mode) store.cancelEdit();
          store.setHeroOffset(appid, mode, { x: 0, y: 0 });
        },
      }, 'Reset Hero Position'));
    }
    return items;
  });

  /** Steam's own "Adjust Logo Position" row opens the plugin's logo editor whenever that is offered. */
  const editLogo = safe('heroMenu', () => undefined, (page: GamePage) => {
    const appid = pageAppId(page);
    const header = menuHeader(appid, null);
    if (!header || !appid) return undefined;
    const mode = header.mode;
    return () => { store.beginEdit('logo', appid, mode); };
  });

  /** "Reset Logo Position" also shows for a position the plugin saved. */
  const hasLogoPosition = safe('heroMenu', () => false, (page: GamePage) => {
    const appid = pageAppId(page);
    return !!appid && !store.standingDown() && !!(store.getLogoPosition(appid, pageMode(page)) || store.getLegacyLogoPosition(appid, pageMode(page)));
  });

  /** "Reset Logo Position" clears the plugin's position, then Steam's own if it has one. */
  const resetLogo = safe('heroMenu', () => undefined, (page: GamePage) => {
    const appid = pageAppId(page);
    if (!appid || store.standingDown()) return undefined;
    return () => {
      const mode = pageMode(page);
      const editor = store.getEditor();
      if (editor?.kind === 'logo' && editor.appid === appid && editor.mode === mode) store.cancelEdit();
      store.setLogoPosition(appid, mode, null);
      if (page.state?.customLogoPosition) page.OnResetLogoPosition?.();
    };
  });

  return {
    logoBox, applyLogoBox, heroStyle, applyHeroStyle, capsuleOverlay, libraryMenuItems,
    heroMenuItems, editLogo, hasLogoPosition, resetLogo,
  };
}

/** The window a context menu belongs to, when Steam exposes it. */
function menuWindow(menu: unknown): Window | null {
  const props = (menu as { props?: Record<string, any> } | undefined)?.props;
  const candidate = props?.ownerWindow ?? props?.instance?.ownerWindow ?? props?.navigator?.ownerWindow;
  return candidate && typeof candidate === 'object' && 'document' in candidate ? candidate : null;
}
