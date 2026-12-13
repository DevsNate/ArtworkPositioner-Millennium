// Styles for the on-page editors, rendered by the overlay itself (no global
// stylesheet, nothing injected into Steam's windows). The logo editor uses
// Steam's own resize grid; these rules only cover what Steam has no class for.
export const editorStyles = `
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

.ap-toolbar { pointer-events: auto; z-index: 10000; display: flex; align-items: center; gap: 8px; }
.ap-toolbar .DialogButton { width: auto !important; min-width: 0 !important; padding: 0 20px !important; margin: 0 !important; }
`;
