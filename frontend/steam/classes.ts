// Steam's class-name module for the game header (TopCapsule, BoxSizer, ImgSrc…),
// looked up by its keys so nothing depends on the hashed names.
import { findModule } from 'millennium';
import type { HeaderClasses } from '../core/page-prefs';

export type AllHeaderClasses = HeaderClasses & {
  BoxSizer: string;
  BoxSizerValidRegion: string;
  // Steam's own resize grid, as drawn by its "Adjust Logo Position" editor.
  BoxSizerGridBox?: string;
  BoxSizerEdge?: string;
  TopLeft?: string;
  Top?: string;
  TopRight?: string;
  Left?: string;
  Middle?: string;
  Right?: string;
  BottomLeft?: string;
  Bottom?: string;
  BottomRight?: string;
};

let cached: AllHeaderClasses | null | undefined;

export function headerClasses(): AllHeaderClasses | null {
  if (cached !== undefined && cached !== null) return cached;
  try {
    cached = findModule((module: any) => module && typeof module === 'object'
      && typeof module.TopCapsule === 'string' && typeof module.BoxSizer === 'string'
      && typeof module.BoxSizerValidRegion === 'string' && typeof module.ImgSrc === 'string') ?? null;
  } catch {
    cached = null;
  }
  return cached ?? null;
}
