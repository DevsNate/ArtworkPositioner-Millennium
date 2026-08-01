export type GamePageHeroSettings = {
  version: 2;
  gamePageHeroWidth: 'full' | 'original';
  gamePageHeroArea: number | null;
  gamePageHeroHeight: number | null;
};

const LEGACY_DEFAULT_GAME_PAGE_HERO_AREA = 28;
const LEGACY_DEFAULT_GAME_PAGE_HERO_HEIGHT = 100;
export const GAME_PAGE_HERO_AREA_MIN = 0;
export const GAME_PAGE_HERO_AREA_MAX = 100;
export const GAME_PAGE_HERO_HEIGHT_MIN = 60;
export const GAME_PAGE_HERO_HEIGHT_MAX = 140;
export const GAME_PAGE_HERO_STEP = 0.1;
export const GAME_PAGE_HERO_STYLE_ID = 'artwork-positioner-game-page-hero-style';

export const defaultGamePageHeroSettings: GamePageHeroSettings = {
  version: 2,
  gamePageHeroWidth: 'original',
  gamePageHeroArea: null,
  gamePageHeroHeight: null,
};

const normalizeGamePageHeroValue = (value: unknown, min: number, max: number) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.round(Math.max(min, Math.min(max, value)) * 10) / 10;
};

export const normalizeGamePageHeroSettings = (value: unknown): GamePageHeroSettings => {
  const saved = value && typeof value === 'object'
    ? value as Partial<GamePageHeroSettings> & { version?: unknown }
    : {};
  const isCurrentVersion = saved.version === 2;
  const normalizedArea = normalizeGamePageHeroValue(
    saved.gamePageHeroArea,
    GAME_PAGE_HERO_AREA_MIN,
    GAME_PAGE_HERO_AREA_MAX,
  );
  const normalizedHeight = normalizeGamePageHeroValue(
    saved.gamePageHeroHeight,
    GAME_PAGE_HERO_HEIGHT_MIN,
    GAME_PAGE_HERO_HEIGHT_MAX,
  );

  return {
    version: 2,
    gamePageHeroWidth: saved.gamePageHeroWidth === 'full' ? 'full' : 'original',
    gamePageHeroArea: !isCurrentVersion && normalizedArea === LEGACY_DEFAULT_GAME_PAGE_HERO_AREA
      ? null
      : normalizedArea,
    gamePageHeroHeight: !isCurrentVersion && normalizedHeight === LEGACY_DEFAULT_GAME_PAGE_HERO_HEIGHT
      ? null
      : normalizedHeight,
  };
};

export const buildGamePageHeroCss = (settings: GamePageHeroSettings) => {
  const fullWidthCss = settings.gamePageHeroWidth === 'full' ? `
body.DesktopUI .HNbe3eZf6H7dtJ042x1vM.HSQWw9HUAP6jtA2OZjS-u,
body.DesktopUI .QlR9EFwTdUNm_J5vx54_Z .HNbe3eZf6H7dtJ042x1vM {
  max-width: 100% !important;
  -webkit-mask-image: none !important;
  width: calc(100% + 128px) !important;
}
` : '';

  const areaCss = settings.gamePageHeroArea === null ? '' : `
body.DesktopUI {
  --artwork-positioner-game-page-hero-area-vh: ${settings.gamePageHeroArea};
  --artwork-positioner-game-page-hero-area: calc(var(--artwork-positioner-game-page-hero-area-vh) * 1vh);
}

body.DesktopUI .NZMJ6g2iVnFsOOp-lDmIP {
  --header-height: var(--artwork-positioner-game-page-hero-area) !important;
  height: var(--artwork-positioner-game-page-hero-area) !important;
  min-height: var(--artwork-positioner-game-page-hero-area) !important;
  max-height: var(--artwork-positioner-game-page-hero-area) !important;
}

body.DesktopUI .NZMJ6g2iVnFsOOp-lDmIP._1ZNHIcPSbQl11wXtomcqgH {
  height: var(--artwork-positioner-game-page-hero-area) !important;
}
`;

  const heightCss = settings.gamePageHeroHeight === null ? '' : `
body.DesktopUI {
  --artwork-positioner-game-page-hero-media-height-percent: ${settings.gamePageHeroHeight};
  --artwork-positioner-game-page-hero-media-height: calc(var(--artwork-positioner-game-page-hero-media-height-percent) * 1%);
}

body.DesktopUI .NZMJ6g2iVnFsOOp-lDmIP ._1IX7FPSY9Jb82KhBVBSkZa,
body.DesktopUI .NZMJ6g2iVnFsOOp-lDmIP .QlR9EFwTdUNm_J5vx54_Z {
  height: var(--artwork-positioner-game-page-hero-media-height) !important;
  max-height: none !important;
}
`;

  return `${areaCss}${heightCss}${fullWidthCss}`;
};
