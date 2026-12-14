// Reset / Cancel / Done, three of Steam's own buttons (Done as its primary
// button), in the corner the user chose (bottom right by default). Shared by
// both editors.
import { useLayoutEffect, useState, type CSSProperties } from 'react';
import { DialogButton, Focusable } from 'millennium';
import type { DoneButtonPosition } from '../core/store';
import { headerClasses } from '../steam/classes';

export type ToolbarProps = {
  position: DoneButtonPosition;
  bigPicture: boolean;
  /** The game header the editor sits in; bottom corners follow the hero's visible bottom edge. */
  header?: HTMLElement | null;
  onDone(): void;
  onCancel(): void;
  onReset(): void;
  onDirection?(direction: 'up' | 'down' | 'left' | 'right', repeat: boolean): void;
  onSecondary?(): void;
  secondaryLabel?: string;
};

const DIRECTIONS: Record<number, 'up' | 'down' | 'left' | 'right'> = { 9: 'up', 10: 'down', 11: 'left', 12: 'right' };

/**
 * How far the hero image runs past the bottom of the header box (themes such
 * as Fluenty make it taller than the header), so bottom corners sit against
 * the hero's visible edge instead of floating above it.
 */
export function heroOverhang(header: HTMLElement | null | undefined): number {
  const classes = headerClasses();
  const hero = header && classes ? header.querySelector<HTMLElement>(`.${classes.ImgContainer}`) : null;
  if (!header || !hero) return 0;
  const extra = hero.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom;
  return Number.isFinite(extra) ? Math.max(0, Math.min(400, Math.round(extra))) : 0;
}

export function toolbarStyle(position: DoneButtonPosition, bigPicture: boolean, overhang = 0): CSSProperties {
  const gapX = bigPicture ? 32 : 20;
  const gapTop = bigPicture ? 64 : 20;
  const gapBottom = bigPicture ? 32 : 20;
  const style: CSSProperties = { position: bigPicture ? 'fixed' : 'absolute' };
  const transforms: string[] = [];
  if (position.endsWith('_left')) style.left = gapX;
  else if (position.endsWith('_right')) style.right = gapX;
  else {
    style.left = '50%';
    transforms.push('translateX(-50%)');
  }
  if (position.startsWith('top_')) style.top = gapTop;
  else if (position.startsWith('bottom_')) style.bottom = gapBottom - (bigPicture ? 0 : overhang);
  else {
    style.top = '50%';
    transforms.push('translateY(-50%)');
  }
  if (transforms.length) style.transform = transforms.join(' ');
  return style;
}

export function Toolbar(props: ToolbarProps) {
  const { header, bigPicture, position } = props;
  const [overhang, setOverhang] = useState(0);
  // Measured when the editor opens and when the window is resized; nothing polls.
  useLayoutEffect(() => {
    if (bigPicture || !header || !position.startsWith('bottom_')) {
      setOverhang(0);
      return;
    }
    const win = header.ownerDocument.defaultView;
    const measure = () => setOverhang(heroOverhang(header));
    measure();
    win?.addEventListener('resize', measure);
    return () => win?.removeEventListener('resize', measure);
  }, [header, bigPicture, position]);
  return (
    <Focusable
      className={props.bigPicture ? 'ap-toolbar ap-bigpicture' : 'ap-toolbar'}
      style={toolbarStyle(position, bigPicture, overhang)}
      flow-children="row"
      autoFocus={props.bigPicture}
      onOKButton={props.onDone}
      onOKActionDescription="Done"
      onCancelButton={props.onCancel}
      onCancelActionDescription="Cancel"
      onOptionsButton={props.onReset}
      onOptionsActionDescription="Reset"
      onSecondaryButton={props.onSecondary}
      onSecondaryActionDescription={props.secondaryLabel}
      onGamepadDirection={props.onDirection ? (event) => {
        const direction = DIRECTIONS[event.detail.button];
        if (!direction) return;
        props.onDirection?.(direction, !!event.detail.is_repeat);
        event.preventDefault?.();
        event.stopPropagation?.();
      } : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <DialogButton className="ap-btn" onClick={props.onReset}>Reset</DialogButton>
      <DialogButton className="ap-btn" onClick={props.onCancel}>Cancel</DialogButton>
      <DialogButton className="ap-btn Primary" onClick={props.onDone}>Done</DialogButton>
    </Focusable>
  );
}
