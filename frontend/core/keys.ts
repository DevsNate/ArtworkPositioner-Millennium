// Storage keys, unchanged from v1.1 so existing data and downgrades keep working.
//   Logo:  "<appid>" (Desktop), "bigpicture:<appid>" (Big Picture)
//   Hero:  "desktop:<appid>", "desktop-vertical:<appid>" (Desktop),
//          "<appid>", "vertical:<appid>" (Big Picture)

export type Mode = 'desktop' | 'bigpicture';
export type HeroAxis = 'horizontal' | 'vertical';

export const modeFromGamepad = (gamepad: unknown): Mode => (gamepad ? 'bigpicture' : 'desktop');

export function normalizeAppId(value: unknown): number | null {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const appid = Number.parseInt(text, 10);
  return Number.isSafeInteger(appid) && appid > 0 ? appid : null;
}

export const logoKey = (appid: number, mode: Mode) => (mode === 'bigpicture' ? `bigpicture:${appid}` : String(appid));

export function heroKey(appid: number, mode: Mode, axis: HeroAxis) {
  if (axis === 'vertical') return mode === 'desktop' ? `desktop-vertical:${appid}` : `vertical:${appid}`;
  return mode === 'desktop' ? `desktop:${appid}` : String(appid);
}

export function parseHeroKey(key: string): { appid: number; mode: Mode; axis: HeroAxis } | null {
  const patterns: Array<[RegExp, Mode, HeroAxis]> = [
    [/^desktop-vertical:(\d+)$/, 'desktop', 'vertical'],
    [/^vertical:(\d+)$/, 'bigpicture', 'vertical'],
    [/^desktop:(\d+)$/, 'desktop', 'horizontal'],
    [/^(\d+)$/, 'bigpicture', 'horizontal'],
  ];
  for (const [pattern, mode, axis] of patterns) {
    const appid = normalizeAppId(key.match(pattern)?.[1]);
    if (appid) return { appid, mode, axis };
  }
  return null;
}
