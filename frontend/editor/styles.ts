// Styles for the on-page editors, rendered by the overlay itself (no global
// stylesheet, nothing injected into Steam's windows). The logo editor uses
// Steam's own resize grid; these rules only cover what Steam has no class for.
export const editorStyles = `
/* The hero's saved crop wins over a theme that pins object-position with
   !important. The :is() id argument never matches; it only raises the rule
   above class-based theme selectors. */
img:is([style*="--ap-hero-position"], #ap-hero-position) { object-position: var(--ap-hero-position) !important; }

.ap-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 40; }
.ap-overlay * { box-sizing: border-box; }

.ap-shortcut {
  position: absolute; right: 16px; bottom: 16px; pointer-events: auto;
  opacity: 0; transition: opacity 120ms ease;
  padding: 6px 12px; border-radius: 3px; border: none; cursor: pointer;
  font-size: 12px; font-weight: 500; letter-spacing: 0.03em;
  color: #fff; background: rgba(23, 26, 33, 0.72);
}
:hover > .ap-overlay .ap-shortcut, .ap-shortcut:focus-visible { opacity: 1; }
.ap-shortcut:hover { background: rgba(61, 68, 80, 0.9); }

.ap-logo-frame { position: absolute; pointer-events: none; z-index: 50; }
.ap-logo-frame > * { pointer-events: auto; touch-action: none; }
.ap-logo-grid { position: absolute; left: 0; top: 0; }
.ap-logo-grid > * { pointer-events: auto; touch-action: none; }

/* Only when Steam's grid classes can't be found. */
.ap-logo-frame.ap-fallback { outline: 2px dotted rgb(0, 138, 218); }
.ap-fallback .ap-cell-middle { position: absolute; inset: 0; cursor: move; }
.ap-fallback .ap-cell { position: absolute; width: 14px; height: 14px; margin: -7px 0 0 -7px; background: rgb(0, 138, 218); }
.ap-fallback .ap-cell-topleft { left: 0; top: 0; cursor: nwse-resize; }
.ap-fallback .ap-cell-top { left: 50%; top: 0; cursor: ns-resize; }
.ap-fallback .ap-cell-topright { left: 100%; top: 0; cursor: nesw-resize; }
.ap-fallback .ap-cell-left { left: 0; top: 50%; cursor: ew-resize; }
.ap-fallback .ap-cell-right { left: 100%; top: 50%; cursor: ew-resize; }
.ap-fallback .ap-cell-bottomleft { left: 0; top: 100%; cursor: nesw-resize; }
.ap-fallback .ap-cell-bottom { left: 50%; top: 100%; cursor: ns-resize; }
.ap-fallback .ap-cell-bottomright { left: 100%; top: 100%; cursor: nwse-resize; }

.ap-hero-surface { position: absolute; inset: 0; pointer-events: auto; cursor: grab; touch-action: none; z-index: 45; }
.ap-hero-surface.ap-dragging { cursor: grabbing; }

/* Reset / Cancel / Done: one small floating panel styled like a Windows 11
   context menu (the Fluenty look), with Done in the system accent color.
   The selectors outrank Steam's and themes' .DialogButton rules. */
.ap-toolbar {
  pointer-events: auto; z-index: 10000; display: flex; align-items: center; gap: 4px; padding: 4px;
  border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(28, 28, 28, 0.92); backdrop-filter: blur(24px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  font-family: "Segoe UI Variable Text", "Segoe UI", "Motiva Sans", sans-serif;
}
.ap-toolbar .ap-btn.DialogButton {
  width: auto !important; min-width: 72px !important; height: 32px !important; margin: 0 !important; padding: 0 16px !important;
  border: none !important; border-radius: 4px !important; box-shadow: none !important;
  background: transparent !important; color: rgba(255, 255, 255, 0.86) !important;
  font: inherit !important; font-size: 14px !important; line-height: 32px !important; letter-spacing: 0 !important; text-transform: none !important;
  transition: background 80ms ease, color 80ms ease;
}
.ap-toolbar .ap-btn.DialogButton:hover, .ap-toolbar .ap-btn.DialogButton.gpfocus { background: rgba(255, 255, 255, 0.07) !important; color: #fff !important; }
.ap-toolbar .ap-btn.DialogButton:active { background: rgba(255, 255, 255, 0.04) !important; color: rgba(255, 255, 255, 0.7) !important; }
.ap-toolbar .ap-btn.ap-btn-primary.DialogButton { background: var(--SystemAccentColorLight2, #60cdff) !important; color: #000 !important; font-weight: 600 !important; }
.ap-toolbar .ap-btn.ap-btn-primary.DialogButton:hover, .ap-toolbar .ap-btn.ap-btn-primary.DialogButton.gpfocus { background: var(--SystemAccentColorLight3, #8be0ff) !important; color: #000 !important; }
.ap-toolbar .ap-btn.ap-btn-primary.DialogButton:active { background: var(--SystemAccentColorLight1, #4cc2ff) !important; color: rgba(0, 0, 0, 0.75) !important; }
.ap-toolbar.ap-bigpicture { gap: 6px; padding: 6px; border-radius: 10px; }
.ap-toolbar.ap-bigpicture .ap-btn.DialogButton { min-width: 96px !important; height: 44px !important; line-height: 44px !important; font-size: 18px !important; border-radius: 6px !important; }
`;
