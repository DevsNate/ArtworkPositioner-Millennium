// Drag the banner to pan the crop. Steam draws the hero; the hero-style hook
// renders the store's draft as object-position.
import { useEffect, useRef, useState } from 'react';
import { applyHeroDrag, type HeroOffset } from '../core/geometry';
import type { Store } from '../core/store';
import { Toolbar } from './Toolbar';

type Props = { store: Store; capsuleElement: HTMLElement | null; draft: HeroOffset; bigPicture: boolean };

export function HeroEditor({ store, capsuleElement, draft, bigPicture }: Props) {
  const [dragging, setDragging] = useState(false);
  const step = useRef(4);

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

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const start = draft;
    const startX = event.clientX;
    const startY = event.clientY;
    const pointerId = event.pointerId;
    const win = target.ownerDocument.defaultView ?? window;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Capture is a nicety; the window listeners below see every move anyway.
    }
    setDragging(true);
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      store.updateDraft(applyHeroDrag(start, moveEvent.clientX - startX, moveEvent.clientY - startY));
    };
    const end = (endEvent: PointerEvent) => {
      if (endEvent.pointerId !== pointerId) return;
      setDragging(false);
      win.removeEventListener('pointermove', move, true);
      win.removeEventListener('pointerup', end, true);
      win.removeEventListener('pointercancel', end, true);
    };
    win.addEventListener('pointermove', move, true);
    win.addEventListener('pointerup', end, true);
    win.addEventListener('pointercancel', end, true);
  };

  const onDirection = (direction: 'up' | 'down' | 'left' | 'right', repeat: boolean) => {
    step.current = repeat ? Math.min(step.current + 4, 40) : 4;
    const dx = direction === 'left' ? -step.current : direction === 'right' ? step.current : 0;
    const dy = direction === 'up' ? -step.current : direction === 'down' ? step.current : 0;
    store.updateDraft(applyHeroDrag(draft, dx, dy));
  };

  return (
    <>
      <div
        className={`ap-hero-surface${dragging ? ' ap-dragging' : ''}`}
        onPointerDown={onPointerDown}
        onDoubleClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          store.commitEdit();
        }}
      />
      <Toolbar
        position={store.getConfig().done_button_position}
        bigPicture={bigPicture}
        header={capsuleElement}
        onDone={() => store.commitEdit()}
        onCancel={() => store.cancelEdit()}
        onReset={() => store.resetEdit()}
        onDirection={onDirection}
      />
    </>
  );
}
