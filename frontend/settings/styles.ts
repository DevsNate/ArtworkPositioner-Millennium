export const settingsStyles = `
.ap-settings { display: flex; flex-direction: column; gap: 4px; }
.ap-settings code { font-size: 0.92em; padding: 0 3px; border-radius: 2px; background: rgba(255, 255, 255, 0.08); }
.ap-notice { padding: 10px 12px; margin: 4px 0 8px; border-radius: 3px; line-height: 1.45; font-size: 13px; }
.ap-notice-warn { background: rgba(255, 180, 60, 0.12); border-left: 3px solid #ffb43c; color: #f2dcb3; }
.ap-notice-info { background: rgba(26, 159, 255, 0.10); border-left: 3px solid #1a9fff; color: #c7d5e0; }
.ap-muted { color: #8b929a; font-size: 13px; padding: 8px 0; }
.ap-game { padding: 6px 0 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); }
.ap-game-title { font-size: 15px; color: #fff; padding: 4px 0; }
.ap-game-mode { font-size: 11px; color: #8b929a; text-transform: uppercase; letter-spacing: 0.06em; margin-left: 6px; }
.ap-slider-row { display: flex; align-items: center; gap: 10px; }
.ap-slider-row > :first-child { flex: 1 1 auto; min-width: 0; }
.ap-small-button.DialogButton { flex: 0 0 auto; width: auto !important; min-width: 0 !important; padding: 0 14px !important; }
.ap-actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 0; }
.ap-actions .DialogButton { width: auto !important; min-width: 0 !important; padding: 0 16px !important; margin: 0 !important; }
.ap-hooks { display: flex; flex-direction: column; gap: 2px; padding: 4px 0; }
.ap-hook { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; color: #c7d5e0; padding: 4px 0; }
.ap-hook-status { color: #ffb43c; text-align: right; }
.ap-hook-ok .ap-hook-status { color: #59bf40; }
`;
