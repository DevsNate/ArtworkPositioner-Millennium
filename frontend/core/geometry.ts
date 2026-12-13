// Pure geometry for logo boxes and hero crops. No DOM access.

/** Logo geometry as a percent of the logo box's positioning region (v1.1 format). */
export type PercentPosition = {
  unit: 'percent';
  x: number;
  y: number;
  width?: number;
  height?: number;
};
/** luthor112's original pixel format: [left, top], -1 meaning "unchanged". */
export type LegacyPosition = number[];

export type BoxStyle = { left: string; top: string; width: string; height: string };
export type HeroOffset = { x: number; y: number };

export const OFFSET_MIN = -600;
export const OFFSET_MAX = 600;
export const LOGO_MIN_PCT = 1;
const POSITION_LIMIT = 200;

const round = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampOffset(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(clamp(number, OFFSET_MIN, OFFSET_MAX));
}

/** A saved percent position, cleaned up; null for anything unusable. */
export function normalizePosition(value: unknown): PercentPosition | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.unit !== 'percent') return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const position: PercentPosition = {
    unit: 'percent',
    x: round(clamp(x, -POSITION_LIMIT, POSITION_LIMIT)),
    y: round(clamp(y, -POSITION_LIMIT, POSITION_LIMIT)),
  };
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (Number.isFinite(width) && width > 0) position.width = round(clamp(width, LOGO_MIN_PCT, POSITION_LIMIT));
  if (Number.isFinite(height) && height > 0) position.height = round(clamp(height, LOGO_MIN_PCT, POSITION_LIMIT));
  return position;
}

/** Steam's logo box style with the saved geometry laid over it. */
export function logoBoxStyle(position: PercentPosition, stock: BoxStyle): BoxStyle {
  return {
    left: `${position.x}%`,
    top: `${position.y}%`,
    width: position.width !== undefined ? `${position.width}%` : stock.width,
    height: position.height !== undefined ? `${position.height}%` : stock.height,
  };
}

/** CSS object-position for a hero crop; undefined when centered. */
export function heroObjectPosition(offset: HeroOffset): string | undefined {
  const x = clampOffset(offset.x);
  const y = clampOffset(offset.y);
  if (x === 0 && y === 0) return undefined;
  const axis = (value: number) => `calc(50% ${value < 0 ? '-' : '+'} ${Math.abs(value)}px)`;
  return `${axis(x)} ${axis(y)}`;
}

export type LogoHandle = 'move' | 'top' | 'bottom' | 'left' | 'right' | 'topleft' | 'topright' | 'bottomleft' | 'bottomright';

/** Region size in px, and the lowest point (percent of region height) the logo may reach. */
export type LogoBounds = { width: number; height: number; maxBottomPct: number };

export type FullPosition = Required<PercentPosition>;

/**
 * The logo after dragging `handle` by (dx, dy) px from `start`. Moving keeps
 * the size; resizing keeps the opposite edge fixed. The logo never shrinks
 * below 1% or 8px and never goes below `maxBottomPct`.
 */
/** How much of the logo (percent of the header) a move must leave on screen. */
const KEEP_VISIBLE_PCT = 5;

export function applyLogoDrag(start: FullPosition, handle: LogoHandle, dx: number, dy: number, bounds: LogoBounds): FullPosition {
  if (bounds.width <= 0 || bounds.height <= 0) return start;
  const dxPct = (dx / bounds.width) * 100;
  const dyPct = (dy / bounds.height) * 100;
  const minWidth = Math.max(LOGO_MIN_PCT, (8 / bounds.width) * 100);
  const minHeight = Math.max(LOGO_MIN_PCT, (8 / bounds.height) * 100);
  let { x, y, width, height } = start;

  if (handle === 'move') {
    // A sliver always stays on the header, so the logo can't be lost off-screen.
    x = Math.min(Math.max(x + dxPct, KEEP_VISIBLE_PCT - width), 100 - KEEP_VISIBLE_PCT);
    y = Math.max(Math.min(y + dyPct, bounds.maxBottomPct - height), KEEP_VISIBLE_PCT - height);
  } else {
    if (handle.includes('left')) {
      width = Math.max(minWidth, start.width - dxPct);
      x = start.x + start.width - width;
    } else if (handle.includes('right')) {
      width = Math.max(minWidth, start.width + dxPct);
    }
    if (handle.includes('top')) {
      height = Math.max(minHeight, start.height - dyPct);
      y = start.y + start.height - height;
    } else if (handle.includes('bottom')) {
      height = Math.max(minHeight, Math.min(start.height + dyPct, bounds.maxBottomPct - start.y));
    }
  }
  return { unit: 'percent', x: round(x), y: round(y), width: round(width), height: round(height) };
}

/** Keyboard/controller nudge: moves by `step` percent, or resizes when `resize`. */
export function nudgeLogo(start: FullPosition, direction: 'up' | 'down' | 'left' | 'right', step: number, resize: boolean, bounds: LogoBounds): FullPosition {
  const px = { x: (step / 100) * bounds.width, y: (step / 100) * bounds.height };
  const dx = direction === 'left' ? -px.x : direction === 'right' ? px.x : 0;
  const dy = direction === 'up' ? -px.y : direction === 'down' ? px.y : 0;
  return applyLogoDrag(start, resize ? 'bottomright' : 'move', dx, dy, bounds);
}

/** Dragging the banner by (dx, dy) px pans the crop with it. */
export function applyHeroDrag(start: HeroOffset, dx: number, dy: number): HeroOffset {
  return { x: clampOffset(start.x + dx), y: clampOffset(start.y + dy) };
}

/** Converts a luthor112 pixel position once the region size is known. */
export function legacyToPercent(legacy: LegacyPosition, current: FullPosition, regionWidth: number, regionHeight: number): PercentPosition | null {
  if (!Array.isArray(legacy) || regionWidth <= 0 || regionHeight <= 0) return null;
  const left = Number(legacy[0]);
  const top = Number(legacy[1]);
  const usable = (value: number) => Number.isFinite(value) && value !== -1;
  if (!usable(left) && !usable(top)) return null;
  return normalizePosition({
    unit: 'percent',
    x: usable(left) ? (left / regionWidth) * 100 : current.x,
    y: usable(top) ? (top / regionHeight) * 100 : current.y,
  });
}
