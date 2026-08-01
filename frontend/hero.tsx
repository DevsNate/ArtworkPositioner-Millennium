import {
  callable,
  DialogButton,
  DropdownItem,
  EUIMode,
  Field,
  findModule,
  findModuleDetailsByExport,
  findSP,
  IconsModule,
  Millennium,
  Navigation,
  PanelSection,
  routerHook,
  showModal,
  toaster,
  useParams,
} from '@steambrew/client';
import { useEffect, useMemo, useState } from 'react';
import {
  buildGamePageHeroCss,
  defaultGamePageHeroSettings,
  GAME_PAGE_HERO_AREA_MAX,
  GAME_PAGE_HERO_AREA_MIN,
  GAME_PAGE_HERO_HEIGHT_MAX,
  GAME_PAGE_HERO_HEIGHT_MIN,
  GAME_PAGE_HERO_STEP,
  GAME_PAGE_HERO_STYLE_ID,
  normalizeGamePageHeroSettings,
} from './game-page-hero';
import type { GamePageHeroSettings } from './game-page-hero';
import { subscribeToDocument } from './window-runtime';

declare const SteamClient: {
  UI: {
    GetUIMode(): Promise<EUIMode>;
  };
};

type HeroOffsets = Record<string, number>;
type HeroMode = 'bigpicture' | 'desktop';
type HeroAxis = 'horizontal' | 'vertical';
type SetHeroOffsetsParams = { offsets_json: string };

const STORAGE_KEY = 'artwork-positioner:hero:offsets:v1';
const LAST_APPID_STORAGE_KEY = 'artwork-positioner:hero:lastAppId:v1';
const LEGACY_STORAGE_KEY = 'hero-position:offsets:v1';
const LEGACY_LAST_APPID_STORAGE_KEY = 'hero-position:lastAppId:v1';
const GAME_PAGE_HERO_SETTINGS_STORAGE_KEY = 'artwork-positioner:game-page-hero:settings:v1';
const GAME_PAGE_HERO_SETTINGS_CHANGED_EVENT = 'artwork-positioner:game-page-hero-settings-changed';
const OFFSET_MIN = -600;
const OFFSET_MAX = 600;
const OFFSET_STEP = 1;
const DEFAULT_OFFSET = 0;
const SAVE_DEBOUNCE_MS = 200;
const RUNTIME_WATCHDOG_MS = 1000;
const RUNTIME_STYLE_ID = 'hero-position-runtime-style';
const DESKTOP_APPLIED_ATTRIBUTE = 'data-hero-position-desktop-applied';
const DESKTOP_ORIGINAL_VALUE_ATTRIBUTE = 'data-hero-position-original-object-position';
const DESKTOP_ORIGINAL_PRIORITY_ATTRIBUTE = 'data-hero-position-original-object-position-priority';
const BIG_PICTURE_TARGET_ATTRIBUTE = 'data-artwork-positioner-bigpicture-hero-appid';
const MENU_ITEM_CLASS = 'hero-position-menu-item';
const MENU_ITEM_TEXT = 'Adjust Hero Position...';
const setHeroOffsets = callable<[SetHeroOffsetsParams], string | false>('set_hero_offsets');
const getHeroOffsets = callable<[], string | false>('get_hero_offsets');

const SteamThemeSliderComponent = findModuleDetailsByExport(
  (moduleExport) => moduleExport?.prototype?.hasOwnProperty('BShouldTriggerHapticOnSnap')
    && moduleExport?.prototype?.hasOwnProperty('ComputeNormalizedValueForMousePosition'),
)[1];

let gamePageHeroSettings = defaultGamePageHeroSettings;

const isGamepadUIMode = (mode: EUIMode) => mode === EUIMode.GamePad || Number(mode) === 4;

const clampOffset = (value: unknown) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_OFFSET;
  }
  return Math.max(OFFSET_MIN, Math.min(OFFSET_MAX, Math.round(parsed)));
};

const readGamePageHeroSettings = (): GamePageHeroSettings => {
  try {
    const raw = window.localStorage.getItem(GAME_PAGE_HERO_SETTINGS_STORAGE_KEY);
    return raw ? normalizeGamePageHeroSettings(JSON.parse(raw)) : { ...defaultGamePageHeroSettings };
  } catch {
    return { ...defaultGamePageHeroSettings };
  }
};

const writeGamePageHeroSettings = (settings: GamePageHeroSettings) => {
  gamePageHeroSettings = normalizeGamePageHeroSettings(settings);
  window.localStorage.setItem(GAME_PAGE_HERO_SETTINGS_STORAGE_KEY, JSON.stringify(gamePageHeroSettings));
  applyAllGamePageHeroStyles();
  window.dispatchEvent(new CustomEvent(GAME_PAGE_HERO_SETTINGS_CHANGED_EVENT));
};

const normalizeAppIdText = (value: unknown): string | null => {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }

  const appid = Number.parseInt(text, 10);
  return Number.isFinite(appid) && appid > 0 ? String(appid) : null;
};

const rememberLastAppId = (appid: number | string) => {
  const normalized = normalizeAppIdText(appid);
  if (normalized) {
    window.localStorage.setItem(LAST_APPID_STORAGE_KEY, normalized);
  }
};

const offsetKeyForMode = (appid: string, mode: HeroMode, axis: HeroAxis = 'horizontal') => {
  if (axis === 'vertical') {
    return mode === 'desktop' ? `desktop-vertical:${appid}` : `vertical:${appid}`;
  }
  return mode === 'desktop' ? `desktop:${appid}` : appid;
};

const parseOffsetKey = (key: string): { appid: string; mode: HeroMode; axis: HeroAxis } | null => {
  const desktopVerticalAppId = normalizeAppIdText(key.match(/^desktop-vertical:(\d+)$/)?.[1]);
  if (desktopVerticalAppId) {
    return { appid: desktopVerticalAppId, mode: 'desktop', axis: 'vertical' };
  }

  const bigPictureVerticalAppId = normalizeAppIdText(key.match(/^vertical:(\d+)$/)?.[1]);
  if (bigPictureVerticalAppId) {
    return { appid: bigPictureVerticalAppId, mode: 'bigpicture', axis: 'vertical' };
  }

  const desktopAppId = normalizeAppIdText(key.match(/^desktop:(\d+)$/)?.[1]);
  if (desktopAppId) {
    return { appid: desktopAppId, mode: 'desktop', axis: 'horizontal' };
  }

  const bigPictureAppId = normalizeAppIdText(key);
  return bigPictureAppId ? { appid: bigPictureAppId, mode: 'bigpicture', axis: 'horizontal' } : null;
};

const offsetForMode = (offsets: HeroOffsets, appid: string, mode: HeroMode, axis: HeroAxis) =>
  offsets[offsetKeyForMode(appid, mode, axis)] ?? DEFAULT_OFFSET;

const normalizeOffsets = (value: unknown): HeroOffsets => {
  if (!value || typeof value !== 'object') {
    return {};
  }

  return Object.entries(value as Record<string, unknown>).reduce<HeroOffsets>((current, [key, rawOffset]) => {
    const parsedKey = parseOffsetKey(key);
    const offset = clampOffset(rawOffset);
    if (parsedKey && offset !== DEFAULT_OFFSET) {
      current[offsetKeyForMode(parsedKey.appid, parsedKey.mode, parsedKey.axis)] = offset;
    }
    return current;
  }, {});
};

const readOffsets = (): HeroOffsets => {
  try {
    return normalizeOffsets(JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}'));
  } catch {
    return {};
  }
};

const writeOffsets = (offsets: HeroOffsets) => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(offsets));
  applyAllHeroPositionStyles(offsets);
  window.dispatchEvent(new CustomEvent('hero-position:offsets-changed'));
};

type BackendResult = { ok: boolean; error?: string };

const requireSuccessfulBackendResult = (response: string | false) => {
  if (response === false) {
    throw new Error('backend_unavailable');
  }

  const parsed = JSON.parse(response) as BackendResult;
  if (!parsed?.ok) {
    throw new Error(parsed?.error || 'save_failed');
  }
};

const saveOffsetsToDisk = async (_appid: string, _offset: number, offsets: HeroOffsets) => {
  requireSuccessfulBackendResult(await setHeroOffsets({ offsets_json: JSON.stringify(offsets) }));
};

let pendingSave: { appid: string; offset: number; offsets: HeroOffsets; onError: () => void } | null = null;
let saveTimer: number | undefined;
let saveChain: Promise<void> = Promise.resolve();

const scheduleOffsetsSave = (appid: string, offset: number, offsets: HeroOffsets, onError: () => void) => {
  pendingSave = { appid, offset, offsets: { ...offsets }, onError };
  if (saveTimer !== undefined) {
    window.clearTimeout(saveTimer);
  }

  saveTimer = window.setTimeout(() => {
    const job = pendingSave;
    pendingSave = null;
    saveTimer = undefined;
    if (!job) {
      return;
    }

    saveChain = saveChain
      .catch((): void => undefined)
      .then(() => saveOffsetsToDisk(job.appid, job.offset, job.offsets))
      .catch(() => job.onError());
  }, SAVE_DEBOUNCE_MS);
};

const mergeBackendOffsets = async () => {
  try {
    const response = await getHeroOffsets();
    if (!response || typeof response !== 'string') {
      return readOffsets();
    }

    const backendOffsets = normalizeOffsets(JSON.parse(response));
    const merged = normalizeOffsets({ ...backendOffsets, ...readOffsets() });
    writeOffsets(merged);
    if (JSON.stringify(merged) !== JSON.stringify(backendOffsets)) {
      void saveOffsetsToDisk('', DEFAULT_OFFSET, merged).catch((): void => undefined);
    }
    return merged;
  } catch {
    return readOffsets();
  }
};

const heroImageSelectorsForApp = (appid: string) => [
  `img[src*="/customimages/${appid}_hero."]`,
  `img[src*="/${appid}_hero."]`,
  `img[src*="/${appid}_library_hero"]`,
  `img[src*="/librarycache/${appid}/hero"]`,
  `img[src*="/librarycache/${appid}/library_hero"]`,
  `img[src*="/apps/${appid}/library_hero"]`,
  `img[src*="/assets/${appid}/"][src*="/library_hero"]`,
];

const buildHeroPositionCss = (offsets: HeroOffsets, mode: HeroMode) => {
  const appids = new Set<string>();
  Object.keys(offsets).forEach((key) => {
    const parsedKey = parseOffsetKey(key);
    if (parsedKey?.mode === mode) appids.add(parsedKey.appid);
  });

  const positionValue = (offset: number) => {
    const direction = offset < 0 ? '-' : '+';
    return `calc(50% ${direction} ${Math.abs(offset)}px)`;
  };
  const rules = Array.from(appids).map((appid) => {
    const horizontal = clampOffset(offsetForMode(offsets, appid, mode, 'horizontal'));
    const vertical = clampOffset(offsetForMode(offsets, appid, mode, 'vertical'));
    if (horizontal === DEFAULT_OFFSET && vertical === DEFAULT_OFFSET) return '';
    const selectors = mode === 'bigpicture'
      ? [`[${BIG_PICTURE_TARGET_ATTRIBUTE}="${appid}"]`]
      : heroImageSelectorsForApp(appid);
    return `${selectors.join(',\n')} {
  object-position: ${positionValue(horizontal)} ${positionValue(vertical)} !important;
}`;
  }).filter(Boolean);

  return `/* Generated by Hero Position for ${mode === 'desktop' ? 'Desktop' : 'Big Picture'}. */\n${rules.join('\n')}\n`;
};

let bigPictureArtworkClasses: { ImgContainer?: string; ImgSrc?: string } | null = null;

const resolveBigPictureDetailHeroClasses = () => {
  if (!bigPictureArtworkClasses) {
    try {
      bigPictureArtworkClasses = findModule((module: any) =>
        Boolean(module?.TopCapsule && module?.ImgContainer && module?.ImgSrc),
      ) as { ImgContainer?: string; ImgSrc?: string } | null;
    } catch {
      bigPictureArtworkClasses = null;
    }
  }
  return [bigPictureArtworkClasses?.ImgContainer, bigPictureArtworkClasses?.ImgSrc]
    .filter((className): className is string => Boolean(className));
};

const markBigPictureDetailHero = (offsets: HeroOffsets, targetDocument: Document) => {
  const detailHeroClasses = resolveBigPictureDetailHeroClasses();
  const activeImages = new Set<HTMLImageElement>();
  if (detailHeroClasses.length > 0) {
    const appids = new Set<string>();
    Object.keys(offsets).forEach((key) => {
      const parsedKey = parseOffsetKey(key);
      if (parsedKey?.mode !== 'bigpicture') return;
      const horizontal = clampOffset(offsetForMode(offsets, parsedKey.appid, 'bigpicture', 'horizontal'));
      const vertical = clampOffset(offsetForMode(offsets, parsedKey.appid, 'bigpicture', 'vertical'));
      if (horizontal !== DEFAULT_OFFSET || vertical !== DEFAULT_OFFSET) appids.add(parsedKey.appid);
    });

    for (const image of targetDocument.querySelectorAll<HTMLImageElement>('img')) {
      if (!detailHeroClasses.some((className) => image.classList.contains(className))) continue;
      const appid = Array.from(appids).find((candidate) =>
        image.matches(heroImageSelectorsForApp(candidate).join(',')),
      );
      if (!appid) continue;
      image.setAttribute(BIG_PICTURE_TARGET_ATTRIBUTE, appid);
      activeImages.add(image);
    }
  }

  for (const image of targetDocument.querySelectorAll<HTMLImageElement>(`[${BIG_PICTURE_TARGET_ATTRIBUTE}]`)) {
    if (!activeImages.has(image)) image.removeAttribute(BIG_PICTURE_TARGET_ATTRIBUTE);
  }
};

const restoreDesktopHeroImage = (image: HTMLImageElement) => {
  const originalValue = image.getAttribute(DESKTOP_ORIGINAL_VALUE_ATTRIBUTE) ?? '';
  const originalPriority = image.getAttribute(DESKTOP_ORIGINAL_PRIORITY_ATTRIBUTE) ?? '';
  image.style.removeProperty('object-position');
  if (originalValue) {
    image.style.setProperty('object-position', originalValue, originalPriority);
  }
  image.removeAttribute(DESKTOP_APPLIED_ATTRIBUTE);
  image.removeAttribute(DESKTOP_ORIGINAL_VALUE_ATTRIBUTE);
  image.removeAttribute(DESKTOP_ORIGINAL_PRIORITY_ATTRIBUTE);
};

const applyDesktopHeroOffsets = (offsets: HeroOffsets, targetDocument: Document) => {
  const activeImages = new Set<HTMLImageElement>();
  const appids = new Set<string>();
  for (const key of Object.keys(offsets)) {
    const parsedKey = parseOffsetKey(key);
    if (parsedKey?.mode === 'desktop') appids.add(parsedKey.appid);
  }

  for (const appid of appids) {
    const horizontal = clampOffset(offsetForMode(offsets, appid, 'desktop', 'horizontal'));
    const vertical = clampOffset(offsetForMode(offsets, appid, 'desktop', 'vertical'));
    if (horizontal === DEFAULT_OFFSET && vertical === DEFAULT_OFFSET) continue;

    for (const image of targetDocument.querySelectorAll<HTMLImageElement>(heroImageSelectorsForApp(appid).join(','))) {
      activeImages.add(image);
      if (!image.hasAttribute(DESKTOP_APPLIED_ATTRIBUTE)) {
        image.setAttribute(DESKTOP_ORIGINAL_VALUE_ATTRIBUTE, image.style.getPropertyValue('object-position'));
        image.setAttribute(DESKTOP_ORIGINAL_PRIORITY_ATTRIBUTE, image.style.getPropertyPriority('object-position'));
        image.setAttribute(DESKTOP_APPLIED_ATTRIBUTE, 'true');
      }
      const horizontalDirection = horizontal < 0 ? '-' : '+';
      const verticalDirection = vertical < 0 ? '-' : '+';
      image.style.setProperty(
        'object-position',
        `calc(50% ${horizontalDirection} ${Math.abs(horizontal)}px) calc(50% ${verticalDirection} ${Math.abs(vertical)}px)`,
        'important',
      );
    }
  }

  for (const image of targetDocument.querySelectorAll<HTMLImageElement>(`[${DESKTOP_APPLIED_ATTRIBUTE}]`)) {
    if (!activeImages.has(image)) {
      restoreDesktopHeroImage(image);
    }
  }
};

const injectedStyleDocuments = new Set<Document>();
let hookedBigPictureDocument: Document | null = null;
let hookedDesktopDocument: Document | null = null;

const liveHookedDocument = (targetDocument: Document | null) =>
  targetDocument?.defaultView && !targetDocument.defaultView.closed ? targetDocument : null;

const popupDocumentForMode = (mode: HeroMode): Document | null => {
  try {
    const popups = Array.from((globalThis as any).g_PopupManager?.GetPopups?.() ?? []) as any[];
    const prefix = mode === 'desktop' ? 'SP Desktop_' : 'SP BPM_';
    return popups.find((popup) => String(popup?.m_strName ?? '').startsWith(prefix))?.m_popup?.document ?? null;
  } catch {
    return null;
  }
};

const getBigPictureDocument = (): Document | null => {
  const hooked = liveHookedDocument(hookedBigPictureDocument);
  if (hooked) {
    return hooked;
  }

  const popupDocument = popupDocumentForMode('bigpicture');
  if (popupDocument) {
    hookedBigPictureDocument = popupDocument;
    return popupDocument;
  }

  try {
    const candidate = findSP()?.document ?? null;
    return candidate?.title === 'Steam Big Picture Mode' ? candidate : null;
  } catch {
    return null;
  }
};

const getDesktopDocument = (): Document | null => {
  const hooked = liveHookedDocument(hookedDesktopDocument);
  if (hooked) {
    return hooked;
  }

  const popupDocument = popupDocumentForMode('desktop');
  if (popupDocument) {
    hookedDesktopDocument = popupDocument;
    return popupDocument;
  }
  return null;
};

const applyGamePageHeroStyles = (targetDocument: Document | null) => {
  if (!targetDocument?.head) {
    return false;
  }

  let style = targetDocument.getElementById(GAME_PAGE_HERO_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = targetDocument.createElement('style');
    style.id = GAME_PAGE_HERO_STYLE_ID;
    style.setAttribute('data-plugin', 'artwork-positioner');
    targetDocument.head.appendChild(style);
  }
  style.textContent = buildGamePageHeroCss(gamePageHeroSettings);
  injectedStyleDocuments.add(targetDocument);
  return true;
};

const applyAllGamePageHeroStyles = () => {
  applyGamePageHeroStyles(getDesktopDocument());
};

const applyHeroPositionStyles = (offsets: HeroOffsets, targetDocument: Document | null, mode: HeroMode) => {
  if (!targetDocument?.head) {
    return false;
  }

  if (mode === 'desktop') {
    targetDocument.getElementById(RUNTIME_STYLE_ID)?.remove();
    applyDesktopHeroOffsets(offsets, targetDocument);
    injectedStyleDocuments.add(targetDocument);
    return true;
  }

  markBigPictureDetailHero(offsets, targetDocument);

  let style = targetDocument.getElementById(RUNTIME_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = targetDocument.createElement('style');
    style.id = RUNTIME_STYLE_ID;
    style.setAttribute('data-plugin', 'artwork-positioner');
    targetDocument.head.appendChild(style);
  }

  style.textContent = buildHeroPositionCss(offsets, mode);
  style.dataset.heroPositionMode = mode;
  injectedStyleDocuments.add(targetDocument);
  return true;
};

const applyAllHeroPositionStyles = (offsets = readOffsets()) => {
  applyHeroPositionStyles(offsets, getBigPictureDocument(), 'bigpicture');
  applyHeroPositionStyles(offsets, getDesktopDocument(), 'desktop');
};

const appIdFromRouteText = (value: unknown) => {
  const route = String(value ?? '');
  return normalizeAppIdText(route.match(/\/(?:routes\/)?library\/app\/(\d+)/)?.[1])
    ?? normalizeAppIdText(route.match(/\/games\/details\/(\d+)/)?.[1]);
};

const appIdFromSteamHistory = (): string | null => {
  try {
    const entries = (history.state as { memoryhistory?: { initialEntries?: unknown[] } } | null)?.memoryhistory?.initialEntries;
    if (!Array.isArray(entries)) {
      return null;
    }

    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const appid = normalizeAppIdText(String(entries[index] ?? '').match(/\/library\/app\/(\d+)/)?.[1]);
      if (appid) {
        return appid;
      }
    }
  } catch {
    return null;
  }

  return null;
};

const appIdFromCurrentLocation = (): string | null => {
  try {
    return normalizeAppIdText(window.location.pathname.match(/\/hero-position\/(\d+)/)?.[1])
      ?? appIdFromRouteText(window.location.pathname);
  } catch {
    return null;
  }
};

const appIdFromSharedSteamState = (): string | null => {
  try {
    const manager = (globalThis as any).MainWindowBrowserManager;
    return appIdFromRouteText(manager?.m_lastLocation?.pathname)
      ?? appIdFromRouteText(manager?.m_URLRequested)
      ?? appIdFromRouteText(manager?.m_URL)
      ?? normalizeAppIdText((globalThis as any).uiStore?.currentGameListSelection?.nAppId);
  } catch {
    return null;
  }
};

const fallbackAppIdText = () =>
  appIdFromCurrentLocation()
  ?? appIdFromSharedSteamState()
  ?? appIdFromSteamHistory()
  ?? normalizeAppIdText(window.localStorage.getItem(LAST_APPID_STORAGE_KEY));

export const artworkPositionerSettingsStyles = `
.apSettingsShell {
  width: calc(100% - 32px);
  max-width: 920px;
  margin: 16px auto 48px;
  display: grid;
  gap: 16px;
  color: rgba(255, 255, 255, 0.92);
}

.apSettingsShell,
.apSettingsShell * {
  box-sizing: border-box;
}

.apSettingsSection {
  min-width: 0;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 10px;
  background: linear-gradient(145deg, rgba(35, 42, 51, 0.97), rgba(23, 28, 35, 0.97));
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.24);
  backdrop-filter: blur(18px);
}

.apSectionHeader {
  padding: 18px 20px 15px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}

.apSectionKicker {
  margin-bottom: 4px;
  color: #67b7f7;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.11em;
  line-height: 1.2;
  text-transform: uppercase;
}

.apSectionTitle {
  margin: 0;
  color: #fff;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
}

.apSectionDescription {
  max-width: 680px;
  margin: 5px 0 0;
  color: rgba(255, 255, 255, 0.62);
  font-size: 14px;
  line-height: 1.4;
}

.apSectionBody {
  padding: 12px;
}

.apSettingStack {
  display: grid;
  min-width: 0;
  gap: 10px;
}

.apPreferenceRow {
  display: grid;
  min-width: 0;
  min-height: 68px;
  padding: 13px 15px;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
}

.apPreferenceCopy {
  min-width: 0;
}

.apPreferenceLabel {
  color: rgba(255, 255, 255, 0.94);
  font-size: 17px;
  font-weight: 500;
  line-height: 1.25;
}

.apPreferenceDescription {
  margin-top: 3px;
  color: rgba(255, 255, 255, 0.58);
  font-size: 14px;
  line-height: 1.35;
}

.apSelectControl {
  width: 200px;
  min-width: 0;
}

.apSelectControl > * {
  width: 100% !important;
  min-width: 0 !important;
}

.apActionGrid {
  display: grid;
  min-width: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.apActionGrid button {
  width: 100% !important;
  min-width: 0 !important;
  min-height: 42px;
}

.apSliderCard,
.apOffsetCard {
  min-width: 0;
  padding: 13px 15px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
}

.apSliderControl {
  width: 100% !important;
  min-width: 0 !important;
  min-height: 0 !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}

.apInlineAction {
  display: flex;
  margin-top: 10px;
  justify-content: flex-end;
}

.apInlineAction button {
  width: auto !important;
  min-width: 190px;
}

.apOffsetActions {
  margin-top: 10px;
}

.apOffsetActions .apCenterButton {
  grid-column: 1 / -1;
}

.apCurrentGame {
  display: flex;
  min-width: 0;
  padding: 14px 16px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.045);
}

.apCurrentGameValue {
  color: #fff;
  font-size: 17px;
  font-weight: 500;
}

.apPositionContent {
  display: grid;
  min-width: 0;
  gap: 16px;
}

.apPositionGrid {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

@media (min-width: 980px) {
  .apPositionGrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .apSettingsShell {
    width: calc(100% - 20px);
    margin-top: 10px;
    gap: 12px;
  }

  .apSectionHeader {
    padding: 16px;
  }

  .apSectionBody {
    padding: 9px;
  }

  .apSectionTitle {
    font-size: 19px;
  }

  .apPreferenceRow {
    padding: 12px;
  }

  .apPreferenceRowSelect {
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
  }

  .apSelectControl {
    width: 100%;
  }

  .apActionGrid {
    grid-template-columns: minmax(0, 1fr);
  }

  .apOffsetActions .apCenterButton {
    grid-column: auto;
  }

  .apInlineAction button {
    width: 100% !important;
  }
}

/* Mirror Fluenty's Millennium theme-editor layout. */
.apSettingsShell {
  width: auto;
  max-width: none;
  margin: 8px 0 28px;
  display: block;
}

.apCategorySelector {
  width: 100%;
  margin: 0 0 4px;
}

.apCategorySelector > * {
  width: 100% !important;
  min-width: 0 !important;
}

.apSettingStack,
.apPositionContent {
  display: grid;
  gap: 4px;
}

.apPreferenceRow {
  min-height: 72px;
  padding: 16px 20px;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
  border: 0;
  border-radius: 4px;
  background: rgba(8, 8, 8, 0.34);
}

.apPreferenceLabel {
  font-size: 16px;
  font-weight: 400;
}

.apPreferenceDescription {
  margin-top: 2px;
  font-size: 14px;
  line-height: 1.4;
}

.apPreferenceRowSelect {
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px;
}

.apSelectControl {
  width: 106px;
}

.apSliderCard,
.apFluentySliderRow {
  display: block !important;
  position: relative !important;
  width: 100% !important;
  min-width: 0 !important;
  min-height: 132px !important;
  padding: 20px 20px 0 !important;
  border: 0 !important;
  border-radius: 4px !important;
  background: rgba(8, 8, 8, 0.34) !important;
  box-shadow: none !important;
}

.apSliderCard .apSliderControl {
  width: 100% !important;
  padding: 0 !important;
  background: transparent !important;
}

.apFluentySliderRow :is(.SliderControlPanelGroup, .SliderControl, .SliderTrack, .SliderHandleContainer),
.apSliderCard :is(.SliderControlPanelGroup, .SliderControl, .SliderTrack, .SliderHandleContainer) {
  width: 100% !important;
  max-width: none !important;
}

.apInlineAction {
  margin-top: 6px;
}

.apInlineAction button {
  width: auto !important;
  min-width: 106px;
  min-height: 30px;
}

.apActionGrid {
  margin-top: 4px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
}

.apActionGrid button {
  min-height: 34px;
}

.apCurrentGameValue {
  min-width: 78px;
  padding: 6px 12px;
  border-radius: 6px;
  background: rgba(43, 43, 43, 0.95);
  font-size: 14px;
  font-weight: 400;
  text-align: center;
}

.apSettingsGroup {
  display: grid;
  gap: 4px;
  margin-bottom: 16px;
}

.apGroupHeader {
  width: 100%;
  min-height: 50px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  border-radius: 4px;
  background: rgba(33, 33, 33, 0.96);
  color: rgba(255, 255, 255, 0.88);
  font-size: 16px;
  font-weight: 400;
}

.apSettingsGroup .apPreferenceRow,
.apSettingsGroup .apSliderCard,
.apSettingsGroup .apFluentySliderRow {
  background: rgba(8, 8, 8, 0.56) !important;
}

.apSettingsGroup .apSelectControl {
  width: 130px;
}

.apFluentyOffsetBlock {
  display: grid;
  min-width: 0;
  gap: 4px;
}

.apOffsetActions {
  margin: 0 0 4px;
}

.apOffsetActions .apCenterButton {
  grid-column: 1 / -1;
}

/* Layout only: Steam and the active theme own all control colors and visuals. */
.artworkNativeSettings {
  width: auto;
  margin: 8px 0 28px;
  padding: 0;
}

.artworkNativeSettings > *:not(style) {
  width: auto !important;
  margin-right: 0 !important;
  margin-left: 0 !important;
  box-sizing: border-box;
}

.artworkNativeSettings > div {
  padding-right: 0 !important;
  padding-left: 0 !important;
}

.artworkNativeSettingStack,
.artworkNativeSliderBlock {
  display: grid;
  min-width: 0;
  gap: 8px;
}

.artworkNativeSlider {
  width: 100% !important;
  min-width: 0 !important;
  box-sizing: border-box !important;
}

.artworkNativeSlider > div:has(.SliderControlPanelGroup) {
  width: 100% !important;
  flex: 0 0 100% !important;
}

.artworkNativeSlider > div > div:has(.SliderControlPanelGroup) {
  width: 100% !important;
}

.artworkNativeSlider .SliderControlPanelGroup,
.artworkNativeSlider .SliderControlPanelGroup > .Focusable,
.artworkNativeSlider .SliderControl,
.artworkNativeSlider .SliderTrack {
  width: 100% !important;
  max-width: none !important;
  min-width: 0 !important;
  box-sizing: border-box;
}

.artworkNativeSlider .MillenniumThemeSliderValue {
  top: 12px;
  right: 20px;
}

.artworkNativeActions {
  display: grid;
  min-width: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.artworkNativeActions button {
  width: 100% !important;
  min-width: 0 !important;
}

.artworkNativeOffsetActions .artworkNativeCenterButton {
  grid-column: auto;
}

.artworkNativeOffsetActions {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.artworkNativeNudgeContent {
  display: grid;
  width: 100%;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
}

.artworkNativeNudgeLabel {
  grid-column: 2;
  white-space: nowrap;
}

.artworkNativeNudgeArrow {
  width: 18px;
  height: 18px;
  stroke: currentColor;
  stroke-width: 2.75;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.artworkNativeNudgeArrowStart {
  grid-column: 1;
  justify-self: center;
}

.artworkNativeNudgeArrowEnd {
  grid-column: 3;
  justify-self: center;
}

.artworkNativeInlineAction {
  display: flex;
  justify-content: flex-end;
}

.artworkNativeInlineAction button {
  width: auto !important;
}

.artworkNativeCurrentGame {
  min-width: 86px;
  text-align: center;
}

@media (max-width: 410px) {
  .artworkNativeActions {
    grid-template-columns: minmax(0, 1fr);
  }

  .artworkNativeOffsetActions .artworkNativeCenterButton {
    grid-column: auto;
  }

  .artworkNativeOffsetActions {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
`;

const SteamThemeSlider = ({
  label,
  description,
  value,
  min,
  max,
  step,
  valueLabel,
  onChange,
}: {
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  valueLabel?: string;
  onChange: (value: number) => void;
}) => (
  <Field
    className="artworkNativeSlider"
    label={label}
    description={description}
    bottomSeparator="none"
    inlineWrap="shift-children-below"
    verticalAlignment="none"
  >
    <>
      {valueLabel !== undefined && (
        <div className="MillenniumThemeSliderValue">{valueLabel}</div>
      )}
      <SteamThemeSliderComponent
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        onChangeComplete={onChange}
      />
    </>
  </Field>
);

const NudgeButtonContent = ({
  direction,
  label,
  arrowAtEnd = false,
}: {
  direction: 'left' | 'right' | 'up' | 'down';
  label: string;
  arrowAtEnd?: boolean;
}) => {
  const arrowPath = {
    left: 'M16 10H4m5-5-5 5 5 5',
    right: 'M4 10h12m-5-5 5 5-5 5',
    up: 'M10 16V4m-5 5 5-5 5 5',
    down: 'M10 4v12m-5-5 5 5 5-5',
  }[direction];

  return (
    <span className="artworkNativeNudgeContent">
      {!arrowAtEnd && (
        <svg className="artworkNativeNudgeArrow artworkNativeNudgeArrowStart" viewBox="0 0 20 20" aria-hidden="true">
          <path d={arrowPath} fill="none" />
        </svg>
      )}
      <span className="artworkNativeNudgeLabel">{label}</span>
      {arrowAtEnd && (
        <svg className="artworkNativeNudgeArrow artworkNativeNudgeArrowEnd" viewBox="0 0 20 20" aria-hidden="true">
          <path d={arrowPath} fill="none" />
        </svg>
      )}
    </span>
  );
};

const HeroOffsetControl = ({
  label,
  axis,
  offset,
  onChange,
  onReset,
}: {
  label: string;
  axis: HeroAxis;
  offset: number;
  onChange: (offset: number) => void;
  onReset: () => void;
}) => {
  const axisLabel = axis === 'horizontal' ? 'Horizontal' : 'Vertical';
  const description = axis === 'horizontal'
    ? `Move the ${label.toLowerCase()} hero from 600 px left to 600 px right.`
    : `Move the ${label.toLowerCase()} hero from 600 px up to 600 px down.`;

  return (
    <div className="artworkNativeSliderBlock">
      <SteamThemeSlider
        label={`${label} ${axisLabel.toLowerCase()} offset`}
        description={description}
        value={offset}
        min={OFFSET_MIN}
        max={OFFSET_MAX}
        step={OFFSET_STEP}
        valueLabel={`${offset} px`}
        onChange={onChange}
      />
      <div className="artworkNativeActions artworkNativeOffsetActions">
        <DialogButton onClick={() => onChange(offset - 10)}>
          <NudgeButtonContent
            direction={axis === 'horizontal' ? 'left' : 'up'}
            label="-10 px"
          />
        </DialogButton>
        <DialogButton className="artworkNativeCenterButton" onClick={onReset}>
          Center
        </DialogButton>
        <DialogButton onClick={() => onChange(offset + 10)}>
          <NudgeButtonContent
            direction={axis === 'horizontal' ? 'right' : 'down'}
            label="+10 px"
            arrowAtEnd
          />
        </DialogButton>
      </div>
    </div>
  );
};

export const GamePageHeroSettingsContent = () => {
  const [settings, setSettings] = useState<GamePageHeroSettings>(() => readGamePageHeroSettings());

  useEffect(() => {
    const sync = () => setSettings(readGamePageHeroSettings());
    window.addEventListener(GAME_PAGE_HERO_SETTINGS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(GAME_PAGE_HERO_SETTINGS_CHANGED_EVENT, sync);
  }, []);

  const updateSetting = (next: Partial<GamePageHeroSettings>) => {
    const settingsToSave = normalizeGamePageHeroSettings({ ...readGamePageHeroSettings(), ...next });
    setSettings(settingsToSave);
    writeGamePageHeroSettings(settingsToSave);
  };

  return (
    <div className="artworkNativeSettingStack">
      <DropdownItem
        label="Header width"
        description="Choose Steam's original width or extend the header across the page."
        rgOptions={[
          { data: 'full', label: 'Full' },
          { data: 'original', label: 'Original' },
        ]}
        selectedOption={settings.gamePageHeroWidth}
        onChange={(option) => updateSetting({
          gamePageHeroWidth: option.data === 'original' ? 'original' : 'full',
        })}
      />
      <div className="artworkNativeSliderBlock">
        <SteamThemeSlider
          label="Hero area"
          description={settings.gamePageHeroArea === null
            ? "Steam's original value is active. Move the slider to create an override."
            : 'Adjust the hero area above the playbar.'}
          value={settings.gamePageHeroArea ?? GAME_PAGE_HERO_AREA_MIN}
          min={GAME_PAGE_HERO_AREA_MIN}
          max={GAME_PAGE_HERO_AREA_MAX}
          step={GAME_PAGE_HERO_STEP}
          valueLabel={settings.gamePageHeroArea === null
            ? undefined
            : String(settings.gamePageHeroArea)}
          onChange={(gamePageHeroArea) => updateSetting({ gamePageHeroArea })}
        />
        {settings.gamePageHeroArea !== null && (
          <div className="artworkNativeInlineAction">
            <DialogButton onClick={() => updateSetting({ gamePageHeroArea: null })}>
              Use Steam default
            </DialogButton>
          </div>
        )}
      </div>
      <div className="artworkNativeSliderBlock">
        <SteamThemeSlider
          label="Hero image height"
          description={settings.gamePageHeroHeight === null
            ? "Steam's original value is active. Move the slider to create an override."
            : 'Adjust the height of the hero artwork.'}
          value={settings.gamePageHeroHeight ?? GAME_PAGE_HERO_HEIGHT_MIN}
          min={GAME_PAGE_HERO_HEIGHT_MIN}
          max={GAME_PAGE_HERO_HEIGHT_MAX}
          step={GAME_PAGE_HERO_STEP}
          valueLabel={settings.gamePageHeroHeight === null
            ? undefined
            : String(settings.gamePageHeroHeight)}
          onChange={(gamePageHeroHeight) => updateSetting({ gamePageHeroHeight })}
        />
        {settings.gamePageHeroHeight !== null && (
          <div className="artworkNativeInlineAction">
            <DialogButton onClick={() => updateSetting({ gamePageHeroHeight: null })}>
              Use Steam default
            </DialogButton>
          </div>
        )}
      </div>
    </div>
  );
};

export const HeroPositionContent = ({
  initialAppId,
  embedded = false,
}: {
  initialAppId?: string;
  embedded?: boolean;
}) => {
  const resolvedAppId = useMemo(() => normalizeAppIdText(initialAppId) ?? fallbackAppIdText() ?? '', [initialAppId]);
  const [appid, setAppid] = useState(resolvedAppId);
  const [offsets, setOffsets] = useState<HeroOffsets>(() => readOffsets());
  const bigPictureHorizontal = appid ? offsetForMode(offsets, appid, 'bigpicture', 'horizontal') : DEFAULT_OFFSET;
  const bigPictureVertical = appid ? offsetForMode(offsets, appid, 'bigpicture', 'vertical') : DEFAULT_OFFSET;
  const desktopHorizontal = appid ? offsetForMode(offsets, appid, 'desktop', 'horizontal') : DEFAULT_OFFSET;
  const desktopVertical = appid ? offsetForMode(offsets, appid, 'desktop', 'vertical') : DEFAULT_OFFSET;

  useEffect(() => {
    if (!appid) {
      return;
    }
    rememberLastAppId(appid);
  }, [appid]);

  useEffect(() => {
    const syncCurrentAppId = () => {
      const currentAppId = fallbackAppIdText();
      if (currentAppId) {
        setAppid((previous) => previous === currentAppId ? previous : currentAppId);
      }
    };

    syncCurrentAppId();
    const timer = window.setInterval(syncCurrentAppId, RUNTIME_WATCHDOG_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const sync = () => {
      const next = readOffsets();
      setOffsets(next);
      setAppid((current) => current || fallbackAppIdText() || '');
    };

    void mergeBackendOffsets().then((next) => {
      setOffsets(next);
      setAppid((current) => current || fallbackAppIdText() || '');
    });
    window.addEventListener('hero-position:offsets-changed', sync);
    return () => window.removeEventListener('hero-position:offsets-changed', sync);
  }, []);

  const setOffset = (mode: HeroMode, axis: HeroAxis, nextOffset: number) => {
    if (!appid) {
      return;
    }

    const key = offsetKeyForMode(appid, mode, axis);
    const next = { ...readOffsets(), [key]: clampOffset(nextOffset) };
    if (next[key] === DEFAULT_OFFSET) {
      delete next[key];
    }
    setOffsets(next);
    writeOffsets(next);
    scheduleOffsetsSave(key, next[key] ?? DEFAULT_OFFSET, next, () => {
      toaster.toast({
        title: 'Hero Position',
        body: `Could not save the ${mode === 'desktop' ? 'Desktop' : 'Big Picture'} ${axis} offset to disk.`,
        icon: <IconsModule.Image />,
        duration: 2400,
      });
    });
  };

  const resetOffset = (mode: HeroMode, axis: HeroAxis) => {
    if (!appid) {
      return;
    }

    const key = offsetKeyForMode(appid, mode, axis);
    const next = { ...readOffsets() };
    delete next[key];
    setOffsets(next);
    writeOffsets(next);
    scheduleOffsetsSave(key, DEFAULT_OFFSET, next, () => {
      toaster.toast({
        title: 'Hero Position',
        body: `Could not save the ${mode === 'desktop' ? 'Desktop' : 'Big Picture'} ${axis} reset to disk.`,
        icon: <IconsModule.Image />,
        duration: 2400,
      });
    });
    toaster.toast({
      title: 'Hero Position Reset',
      body: `${mode === 'desktop' ? 'Desktop' : 'Big Picture'} ${axis} position was centered for ${appid}.`,
      icon: <IconsModule.Image />,
      duration: 1800,
    });
  };

  const content = (
    <div className="artworkNativeSettingStack">
      <Field
        label="Current game"
        description="Offsets are saved separately for the selected Steam game."
        bottomSeparator="standard"
      >
        <div className="artworkNativeCurrentGame">{appid ? `App ${appid}` : 'None'}</div>
      </Field>
      <HeroOffsetControl
        label="Big Picture"
        axis="horizontal"
        offset={bigPictureHorizontal}
        onChange={(value) => setOffset('bigpicture', 'horizontal', value)}
        onReset={() => resetOffset('bigpicture', 'horizontal')}
      />
      <HeroOffsetControl
        label="Big Picture"
        axis="vertical"
        offset={bigPictureVertical}
        onChange={(value) => setOffset('bigpicture', 'vertical', value)}
        onReset={() => resetOffset('bigpicture', 'vertical')}
      />
      <HeroOffsetControl
        label="Desktop"
        axis="horizontal"
        offset={desktopHorizontal}
        onChange={(value) => setOffset('desktop', 'horizontal', value)}
        onReset={() => resetOffset('desktop', 'horizontal')}
      />
      <HeroOffsetControl
        label="Desktop"
        axis="vertical"
        offset={desktopVertical}
        onChange={(value) => setOffset('desktop', 'vertical', value)}
        onReset={() => resetOffset('desktop', 'vertical')}
      />
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <div className="artworkNativeSettings">
      <style>{artworkPositionerSettingsStyles}</style>
      <PanelSection title="HERO POSITION">
        {content}
      </PanelSection>
    </div>
  );
};

const HeroPositionRoute = () => {
  const { appid } = useParams<{ appid: string }>();
  return <HeroPositionContent initialAppId={appid} />;
};

function openHeroPosition() {
  return {
    SteamButton: (): any => <IconsModule.Image height="20px" />,
  };
}

Millennium?.exposeObj?.({ openHeroPosition });

const openHeroPositionForApp = async (appid: number) => {
  rememberLastAppId(appid);
  const mode = await SteamClient.UI.GetUIMode().catch(() => EUIMode.Desktop);
  if (isGamepadUIMode(mode)) {
    Navigation.Navigate(`/hero-position/${appid}`);
    return;
  }

  showModal(<HeroPositionContent initialAppId={String(appid)} />, window, {
    strTitle: 'Hero Position',
    bHideMainWindowForPopouts: false,
    bForcePopOut: true,
    popupHeight: 360,
    popupWidth: 780,
  });
};

const menuItemText = (item: Element) => item.textContent?.replace(/\s+/g, ' ').trim() ?? '';

const appIdFromArtwork = (targetDocument: Document) => {
  const artworkPatterns = [
    /\/customimages\/(\d+)_(?:logo|hero)\./,
    /\/assets\/(\d+)\//,
    /\/steam\/apps\/(\d+)\//,
  ];

  const candidates = Array.from(targetDocument.querySelectorAll<HTMLImageElement>('img'))
    .map((image) => {
      const source = image.currentSrc || image.getAttribute('src') || '';
      const appid = artworkPatterns.reduce<string | null>(
        (found, pattern) => found ?? normalizeAppIdText(source.match(pattern)?.[1]),
        null,
      );
      if (!appid) {
        return null;
      }

      const bounds = image.getBoundingClientRect();
      const visibleWidth = Math.max(0, Math.min(bounds.right, targetDocument.documentElement.clientWidth) - Math.max(bounds.left, 0));
      const visibleHeight = Math.max(0, Math.min(bounds.bottom, targetDocument.documentElement.clientHeight) - Math.max(bounds.top, 0));
      return { appid, visibleArea: visibleWidth * visibleHeight };
    })
    .filter((candidate): candidate is { appid: string; visibleArea: number } => Boolean(candidate?.visibleArea))
    .sort((left, right) => right.visibleArea - left.visibleArea);

  return candidates[0]?.appid ?? null;
};

const appIdFromBigPictureDocument = (targetDocument: Document) => {
  try {
    const targetWindow = targetDocument.defaultView as (Window & { uiStore?: any }) | null;
    const routeAppId = appIdFromRouteText(targetWindow?.location.pathname);
    if (routeAppId) {
      return routeAppId;
    }

    const targetGlobal = targetWindow as any;
    const managerAppId = appIdFromRouteText(targetGlobal?.MainWindowBrowserManager?.m_lastLocation?.pathname)
      ?? appIdFromRouteText((globalThis as any).MainWindowBrowserManager?.m_lastLocation?.pathname);
    if (managerAppId) {
      return managerAppId;
    }

    const selectedAppId = normalizeAppIdText(targetWindow?.uiStore?.currentGameListSelection?.nAppId)
      ?? normalizeAppIdText((globalThis as any).uiStore?.currentGameListSelection?.nAppId);
    if (selectedAppId) {
      return selectedAppId;
    }

    const artworkAppId = appIdFromArtwork(targetDocument);
    if (artworkAppId) {
      return artworkAppId;
    }

    const entries = (targetWindow?.history.state as { memoryhistory?: { initialEntries?: unknown[] } } | null)
      ?.memoryhistory?.initialEntries;
    if (Array.isArray(entries)) {
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const historyAppId = appIdFromRouteText(entries[index]);
        if (historyAppId) {
          return historyAppId;
        }
      }
    }
  } catch {
    return null;
  }

  return null;
};

const resolveCurrentAppId = (targetDocument: Document) =>
  appIdFromBigPictureDocument(targetDocument) ?? fallbackAppIdText();

const directMenuItems = (parent: Element) =>
  Array.from(parent.querySelectorAll<HTMLElement>(':scope > [role="menuitem"]'));

const findRootAppMenu = (targetDocument: Document) => {
  const parents = new Set<Element>();
  for (const item of targetDocument.querySelectorAll<HTMLElement>('[role="menuitem"]')) {
    if (item.parentElement?.closest('.BasicUIContextMenu')) {
      parents.add(item.parentElement);
    }
  }

  return Array.from(parents).find((parent) => {
    const labels = directMenuItems(parent).map(menuItemText);
    return labels.includes('Manage') && (labels.includes('Properties...') || labels.includes('Cancel'));
  }) ?? null;
};

const reconcileHeroPositionMenu = (targetDocument: Document) => {
  const rootMenu = findRootAppMenu(targetDocument);
  const allHeroItems = Array.from(targetDocument.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    .filter((item) => menuItemText(item) === MENU_ITEM_TEXT);

  if (!rootMenu) {
    for (const item of allHeroItems) {
      if (item.classList.contains(MENU_ITEM_CLASS)) item.remove();
    }
    return;
  }

  let rootItem: HTMLElement | null = null;
  for (const item of allHeroItems) {
    if (item.parentElement === rootMenu && item.classList.contains(MENU_ITEM_CLASS) && !rootItem) {
      rootItem = item;
    } else {
      item.remove();
    }
  }

  const openEditor = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    const appid = resolveCurrentAppId(targetDocument);
    if (!appid) {
      toaster.toast({
        title: 'Hero Position',
        body: 'Could not determine the selected Steam app.',
        icon: <IconsModule.Image />,
        duration: 2400,
      });
      return;
    }
    rememberLastAppId(appid);
    const cancelItem = directMenuItems(rootMenu).find((item) => menuItemText(item) === 'Cancel');
    if (cancelItem) {
      cancelItem.click();
    } else {
      const popup = rootMenu.closest<HTMLElement>('.BasicUIContextMenu');
      if (popup) popup.style.display = 'none';
    }
    window.setTimeout((): void => void openHeroPositionForApp(Number(appid)), 0);
  };

  if (rootItem) {
    rootItem.onclick = openEditor;
    return;
  }

  const items = directMenuItems(rootMenu);
  const reference = items.find((item) => menuItemText(item) === 'Properties...')
    ?? items.find((item) => menuItemText(item) === 'Cancel');
  if (!reference) {
    return;
  }

  rootItem = reference.cloneNode(false) as HTMLElement;
  rootItem.classList.add(MENU_ITEM_CLASS);
  rootItem.dataset.heroPositionMenuItem = 'true';
  rootItem.textContent = MENU_ITEM_TEXT;
  rootItem.onclick = openEditor;
  rootMenu.insertBefore(rootItem, reference);
};

const menuDocumentSubscriptions = new Map<Document, () => void>();
const queuedMenuDocuments = new WeakSet<Document>();
let runtimeWatchdog: number | undefined;

const scheduleDocumentReconcile = (targetDocument: Document, mode: HeroMode) => {
  if (queuedMenuDocuments.has(targetDocument)) return;
  queuedMenuDocuments.add(targetDocument);
  (targetDocument.defaultView ?? window).queueMicrotask(() => {
    queuedMenuDocuments.delete(targetDocument);
    applyHeroPositionStyles(readOffsets(), targetDocument, mode);
    reconcileHeroPositionMenu(targetDocument);
  });
};

const observeArtworkDocument = (targetDocument: Document, mode: HeroMode) => {
  if (menuDocumentSubscriptions.has(targetDocument)) {
    scheduleDocumentReconcile(targetDocument, mode);
    return;
  }

  menuDocumentSubscriptions.set(
    targetDocument,
    subscribeToDocument(targetDocument, () => scheduleDocumentReconcile(targetDocument, mode)),
  );
};

const ensureBigPictureIntegration = () => {
  const bigPictureDocument = getBigPictureDocument();
  const desktopDocument = getDesktopDocument();
  const offsets = readOffsets();
  applyHeroPositionStyles(offsets, bigPictureDocument, 'bigpicture');
  applyHeroPositionStyles(offsets, desktopDocument, 'desktop');
  applyGamePageHeroStyles(desktopDocument);
  if (bigPictureDocument) {
    observeArtworkDocument(bigPictureDocument, 'bigpicture');
  }
  if (desktopDocument) observeArtworkDocument(desktopDocument, 'desktop');
};

export const attachHeroToPopup = (popup: any) => {
  const targetDocument = popup?.m_popup?.document as Document | undefined;
  const popupName = String(popup?.m_strName ?? '');
  if (!targetDocument) {
    return;
  }

  if (popupName.startsWith('SP BPM_') || targetDocument.title === 'Steam Big Picture Mode') {
    hookedBigPictureDocument = targetDocument;
  } else if (popupName.startsWith('SP Desktop_') || targetDocument.title === 'Steam') {
    hookedDesktopDocument = targetDocument;
  } else {
    return;
  }
  window.setTimeout(ensureBigPictureIntegration, 0);
};

const startBigPictureIntegration = () => {
  ensureBigPictureIntegration();
  if (runtimeWatchdog === undefined) {
    runtimeWatchdog = window.setInterval(ensureBigPictureIntegration, RUNTIME_WATCHDOG_MS);
  }
};

export const stopHeroModule = () => {
  routerHook.removeRoute('/hero-position/:appid');
  if (runtimeWatchdog !== undefined) {
    window.clearInterval(runtimeWatchdog);
    runtimeWatchdog = undefined;
  }
  menuDocumentSubscriptions.forEach((unsubscribe, targetDocument) => {
    unsubscribe();
    targetDocument.querySelectorAll(`.${MENU_ITEM_CLASS}`).forEach((item) => item.remove());
  });
  menuDocumentSubscriptions.clear();
  injectedStyleDocuments.forEach((targetDocument) => {
    targetDocument.getElementById(RUNTIME_STYLE_ID)?.remove();
    targetDocument.getElementById(GAME_PAGE_HERO_STYLE_ID)?.remove();
  });
  injectedStyleDocuments.forEach((targetDocument) => {
    targetDocument.querySelectorAll<HTMLImageElement>(`[${DESKTOP_APPLIED_ATTRIBUTE}]`).forEach(restoreDesktopHeroImage);
    targetDocument.querySelectorAll<HTMLImageElement>(`[${BIG_PICTURE_TARGET_ATTRIBUTE}]`)
      .forEach((image) => image.removeAttribute(BIG_PICTURE_TARGET_ATTRIBUTE));
  });
  injectedStyleDocuments.clear();
  hookedBigPictureDocument = null;
  hookedDesktopDocument = null;
};

export function initializeHeroModule() {
  gamePageHeroSettings = readGamePageHeroSettings();
  window.localStorage.setItem(GAME_PAGE_HERO_SETTINGS_STORAGE_KEY, JSON.stringify(gamePageHeroSettings));
  if (!window.localStorage.getItem(STORAGE_KEY)) {
    const legacyOffsets = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyOffsets) window.localStorage.setItem(STORAGE_KEY, legacyOffsets);
  }
  if (!window.localStorage.getItem(LAST_APPID_STORAGE_KEY)) {
    const legacyAppId = window.localStorage.getItem(LEGACY_LAST_APPID_STORAGE_KEY);
    if (legacyAppId) window.localStorage.setItem(LAST_APPID_STORAGE_KEY, legacyAppId);
  }

  routerHook.removeRoute('/hero-position/:appid');
  routerHook.addRoute('/hero-position/:appid', HeroPositionRoute, { exact: true });
  startBigPictureIntegration();
  void mergeBackendOffsets().then(ensureBigPictureIntegration);
  console.log('[artwork-positioner] Hero offsets loaded');
}
