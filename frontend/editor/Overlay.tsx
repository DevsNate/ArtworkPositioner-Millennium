// Mounted by Steam inside each game page's top capsule (editor-mount patch).
// It tells the store which game page is open, re-renders Steam's capsule when
// this game's saved values change, and hosts the editors.
import { useEffect, useRef, useState } from 'react';
import { heroObjectPosition, legacyToPercent } from '../core/geometry';
import { modeFromGamepad, normalizeAppId } from '../core/keys';
import { buildPagePrefsCss } from '../core/page-prefs';
import type { Store } from '../core/store';
import { headerClasses } from '../steam/classes';
import type { Capsule } from '../steam/hooks';
import { HeroEditor } from './HeroEditor';
import { LogoEditor, readBoxPosition } from './LogoEditor';
import { editorStyles } from './styles';

/** Everything about one game page that, when it changes, needs Steam to redraw it. */
export function renderSignature(store: Store, appid: number, mode: 'desktop' | 'bigpicture') {
  const editor = store.getEditor();
  const mine = editor && editor.appid === appid && editor.mode === mode ? editor : null;
  return JSON.stringify([
    store.getLogoPosition(appid, mode),
    heroObjectPosition(store.getHeroOffset(appid, mode)),
    mine,
    store.getPagePrefs(),
    store.getConfig().show_button,
    store.getConfig().done_button_position,
    store.standingDown(),
  ]);
}

export function createOverlay(store: Store) {
  return function Overlay({ capsule }: { capsule: Capsule }) {
    const appid = normalizeAppId(capsule.props.appid);
    const mode = modeFromGamepad(capsule.props.apGamepad);
    const editMode = !!capsule.props.editMode;
    const root = useRef<HTMLDivElement | null>(null);
    const [capsuleElement, setCapsuleElement] = useState<HTMLElement | null>(null);

    // This game page is open: menu items and settings buttons become available.
    useEffect(() => {
      const element = root.current?.parentElement ?? null;
      setCapsuleElement(element);
      if (!appid) return;
      const token = store.registerHeader({ appid, mode, window: element?.ownerDocument.defaultView ?? null });
      return () => store.unregisterHeader(token);
    }, [appid, mode]);

    // Redraw Steam's capsule (and so the logo box and hero) when this game's values change.
    useEffect(() => {
      if (!appid) return;
      let last = renderSignature(store, appid, mode);
      return store.subscribe(() => {
        const next = renderSignature(store, appid, mode);
        if (next === last) return;
        last = next;
        try {
          capsule.forceUpdate();
        } catch (error) {
          console.error('[artwork-positioner] Could not redraw the game header', error);
        }
      });
    }, [appid, mode, capsule]);

    // Steam's own "Adjust Logo Position" closes the plugin's editor for this game.
    useEffect(() => {
      if (!editMode || !appid) return;
      const editor = store.getEditor();
      if (editor && editor.appid === appid && editor.mode === mode) store.cancelEdit();
    }, [editMode, appid, mode, store.getEditor()]);

    // luthor112's pixel positions are converted once the logo is on screen.
    useEffect(() => {
      if (!appid || !capsuleElement) return;
      const legacy = store.getLegacyLogoPosition(appid, mode);
      const classes = headerClasses();
      if (!legacy || !classes) return;
      const region = capsuleElement.querySelector<HTMLElement>(`.${classes.BoxSizerValidRegion}`);
      const box = region?.querySelector<HTMLElement>(`.${classes.BoxSizer}`);
      const current = region && box ? readBoxPosition({ region, box }) : null;
      if (!region || !current) return;
      const converted = legacyToPercent(legacy, current, region.clientWidth, region.clientHeight);
      store.setLogoPosition(appid, mode, converted);
    }, [appid, mode, capsuleElement]);

    if (!appid) return null;
    const editor = store.getEditor();
    const mine = editor && editor.appid === appid && editor.mode === mode ? editor : null;
    const bigPicture = mode === 'bigpicture';
    const config = store.getConfig();
    const css = editorStyles + (bigPicture ? '' : buildPagePrefsCss(store.getPagePrefs(), headerClasses()));

    return (
      <div ref={root} className="ap-overlay">
        <style>{css}</style>
        {!mine && !bigPicture && config.show_button && !editMode && (
          <button
            type="button"
            className="ap-shortcut"
            title="Move or resize this game's logo"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              store.beginEdit('logo', appid, mode);
            }}
          >
            Move Logo
          </button>
        )}
        {mine?.kind === 'logo' && <LogoEditor store={store} capsuleElement={capsuleElement} draft={mine.draft} bigPicture={bigPicture} />}
        {mine?.kind === 'hero' && <HeroEditor store={store} capsuleElement={capsuleElement} draft={mine.draft} bigPicture={bigPicture} />}
      </div>
    );
  };
}
