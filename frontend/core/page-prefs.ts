// Desktop game-page preferences: header width, hero area and hero height.
// Class names come from Steam's own class module at runtime, never hard-coded.

export type PagePrefs = {
  gamePageHeroWidth: 'full' | 'original';
  /** Header height in vh, or null for Steam's own. */
  gamePageHeroArea: number | null;
  /** Hero image height in percent of the header, or null for Steam's own. */
  gamePageHeroHeight: number | null;
};

export type HeaderClasses = {
  TopCapsule: string;
  ImgSrc: string;
  ImgBlur: string;
  ImgContainer: string;
  FallbackArt: string;
  HeaderBackgroundImage: string;
};

export const HERO_AREA_MIN = 0;
export const HERO_AREA_MAX = 100;
export const HERO_HEIGHT_MIN = 60;
export const HERO_HEIGHT_MAX = 140;
export const PAGE_PREF_STEP = 0.1;

// v1.1 wrote these as defaults before they meant "Steam's own".
const LEGACY_DEFAULT_AREA = 28;
const LEGACY_DEFAULT_HEIGHT = 100;

export const defaultPagePrefs: PagePrefs = { gamePageHeroWidth: 'original', gamePageHeroArea: null, gamePageHeroHeight: null };

const normalizeValue = (value: unknown, min: number, max: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.round(Math.max(min, Math.min(max, value)) * 10) / 10;
};

/** Accepts the current shape and v1.1's localStorage shape (version 1 or 2). */
export function normalizePagePrefs(value: unknown): PagePrefs {
  const saved = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const legacyDefaults = saved.version !== undefined && saved.version !== 2 && saved.version !== 3;
  const area = normalizeValue(saved.gamePageHeroArea, HERO_AREA_MIN, HERO_AREA_MAX);
  const height = normalizeValue(saved.gamePageHeroHeight, HERO_HEIGHT_MIN, HERO_HEIGHT_MAX);
  return {
    gamePageHeroWidth: saved.gamePageHeroWidth === 'full' ? 'full' : 'original',
    gamePageHeroArea: legacyDefaults && area === LEGACY_DEFAULT_AREA ? null : area,
    gamePageHeroHeight: legacyDefaults && height === LEGACY_DEFAULT_HEIGHT ? null : height,
  };
}

export function buildPagePrefsCss(prefs: PagePrefs, c: HeaderClasses | null): string {
  if (!c) return '';
  const parts: string[] = [];
  if (prefs.gamePageHeroArea !== null) {
    parts.push(`body.DesktopUI .${c.TopCapsule}, body.DesktopUI .${c.TopCapsule}.${c.FallbackArt} {
  --header-height: ${prefs.gamePageHeroArea}vh !important;
  height: ${prefs.gamePageHeroArea}vh !important;
  min-height: ${prefs.gamePageHeroArea}vh !important;
  max-height: ${prefs.gamePageHeroArea}vh !important;
}`);
  }
  if (prefs.gamePageHeroHeight !== null) {
    parts.push(`body.DesktopUI .${c.TopCapsule} .${c.HeaderBackgroundImage},
body.DesktopUI .${c.TopCapsule} .${c.ImgContainer} {
  height: ${prefs.gamePageHeroHeight}% !important;
  max-height: none !important;
}`);
  }
  if (prefs.gamePageHeroWidth === 'full') {
    parts.push(`body.DesktopUI .${c.ImgSrc}.${c.ImgBlur},
body.DesktopUI .${c.ImgContainer} .${c.ImgSrc} {
  max-width: 100% !important;
  -webkit-mask-image: none !important;
  width: calc(100% + 128px) !important;
}`);
  }
  return parts.join('\n');
}
