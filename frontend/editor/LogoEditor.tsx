// Drag to move, drag a handle to resize. Steam keeps drawing the logo itself:
// every change goes into the store's draft, and the logo-box hook renders it.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { applyLogoDrag, nudgeLogo, type FullPosition, type LogoBounds, type LogoHandle } from '../core/geometry';
import type { Store } from '../core/store';
import { headerClasses, type AllHeaderClasses } from '../steam/classes';
import { Toolbar } from './Toolbar';

// Steam's 3x3 resize grid, in its DOM order: eight edges around the move cell.
const CELLS = [
  ['topleft', 'TopLeft'], ['top', 'Top'], ['topright', 'TopRight'],
  ['left', 'Left'], ['move', 'Middle'], ['right', 'Right'],
  ['bottomleft', 'BottomLeft'], ['bottom', 'Bottom'], ['bottomright', 'BottomRight'],
] as const satisfies ReadonlyArray<readonly [LogoHandle, keyof AllHeaderClasses]>;
const pct = (value: number, total: number) => Math.round((value / total) * 100000) / 1000;

type Elements = { region: HTMLElement; box: HTMLElement };

function findElements(capsule: HTMLElement | null): Elements | null {
  const classes = headerClasses();
  if (!capsule || !classes) return null;
  const region = capsule.querySelector<HTMLElement>(`.${classes.BoxSizerValidRegion}`);
  const box = region?.querySelector<HTMLElement>(`.${classes.BoxSizer}`);
  return region && box ? { region, box } : null;
}

/** Region size and the play-bar boundary, measured when a drag starts. */
function measureBounds(capsule: HTMLElement, region: HTMLElement): LogoBounds {
  const regionRect = region.getBoundingClientRect();
  const capsuleRect = capsule.getBoundingClientRect();
  const details = capsule.parentElement?.nextElementSibling as HTMLElement | null;
  const detailsRect = details?.getBoundingClientRect();
  const lower = detailsRect && detailsRect.width > 0 && detailsRect.top >= capsuleRect.bottom ? detailsRect.top : capsuleRect.bottom;
  const maxBottomPct = regionRect.height > 0 ? ((lower - regionRect.top) / regionRect.height) * 100 : 100;
  return { width: region.clientWidth, height: region.clientHeight, maxBottomPct: Math.max(maxBottomPct, 1) };
}

export function readBoxPosition({ region, box }: Elements): FullPosition | null {
  if (region.clientWidth <= 0 || region.clientHeight <= 0) return null;
  return {
    unit: 'percent',
    x: pct(box.offsetLeft, region.clientWidth),
    y: pct(box.offsetTop, region.clientHeight),
    width: pct(box.offsetWidth, region.clientWidth),
    height: pct(box.offsetHeight, region.clientHeight),
  };
}

type Props = { store: Store; capsuleElement: HTMLElement | null; draft: FullPosition | null; bigPicture: boolean };

export function LogoEditor({ store, capsuleElement, draft, bigPicture }: Props) {
  const [elements, setElements] = useState<Elements | null>(null);
  const [resizeMode, setResizeMode] = useState(false);
  const step = useRef(0.25);

  useLayoutEffect(() => {
    const found = findElements(capsuleElement);
    setElements((previous) => (previous?.region === found?.region && previous?.box === found?.box ? previous : found));
    if (found && !draft) {
      const current = readBoxPosition(found);
      if (current) store.seedDraft(current);
    }
  });

  // Escape finishes, like v1.1. Listening on this game page's own window.
  useEffect(() => {
    const win = capsuleElement?.ownerDocument.defaultView;
    if (!win) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      store.commitEdit();
    };
    win.addEventListener('keydown', onKey, true);
    return () => win.removeEventListener('keydown', onKey, true);
  }, [capsuleElement, store]);

  const startDrag = (handle: LogoHandle) => (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !draft || !elements || !capsuleElement) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const start = draft;
    const startX = event.clientX;
    const startY = event.clientY;
    const bounds = measureBounds(capsuleElement, elements.region);
    const pointerId = event.pointerId;
    const win = target.ownerDocument.defaultView ?? window;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Capture is a nicety; the window listeners below see every move anyway.
    }
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      store.updateDraft(applyLogoDrag(start, handle, moveEvent.clientX - startX, moveEvent.clientY - startY, bounds));
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      win.removeEventListener('pointermove', move, true);
      win.removeEventListener('pointerup', end, true);
      win.removeEventListener('pointercancel', end, true);
    };
    win.addEventListener('pointermove', move, true);
    win.addEventListener('pointerup', end, true);
    win.addEventListener('pointercancel', end, true);
  };

  const onDirection = (direction: 'up' | 'down' | 'left' | 'right', repeat: boolean) => {
    if (!draft || !elements || !capsuleElement) return;
    step.current = repeat ? Math.min(step.current + 0.25, 2) : 0.25;
    store.updateDraft(nudgeLogo(draft, direction, step.current, resizeMode, measureBounds(capsuleElement, elements.region)));
  };

  const toolbar = (
    <Toolbar
      position={store.getConfig().done_button_position}
      bigPicture={bigPicture}
      header={capsuleElement}
      onDone={() => store.commitEdit()}
      onCancel={() => store.cancelEdit()}
      onReset={() => store.resetEdit()}
      onDirection={onDirection}
      onSecondary={() => setResizeMode((value) => !value)}
      secondaryLabel={resizeMode ? 'Move' : 'Resize'}
    />
  );

  const classes = headerClasses();
  const native = !!(classes?.BoxSizerGridBox && classes.BoxSizerEdge && CELLS.every(([, key]) => classes[key]));
  const commit = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    store.commitEdit();
  };

  const frame = draft && elements && createPortal(
    <div
      className={`ap-logo-frame${native ? '' : ' ap-fallback'}`}
      style={{ left: `${draft.x}%`, top: `${draft.y}%`, width: `${draft.width}%`, height: `${draft.height}%` }}
    >
      {native && classes ? (
        <div className={`${classes.BoxSizerGridBox} ap-logo-grid`}>
          {CELLS.map(([handle, key]) => (
            <div
              key={handle}
              className={`${classes.BoxSizerEdge} ${classes[key]}`}
              onPointerDown={startDrag(handle)}
              onDoubleClick={handle === 'move' ? commit : undefined}
            />
          ))}
        </div>
      ) : (
        CELLS.map(([handle]) => (
          <div
            key={handle}
            className={handle === 'move' ? 'ap-cell-middle' : `ap-cell ap-cell-${handle}`}
            onPointerDown={startDrag(handle)}
            onDoubleClick={handle === 'move' ? commit : undefined}
          />
        ))
      )}
    </div>,
    elements.region,
  );

  return (
    <>
      {frame}
      {toolbar}
    </>
  );
}
