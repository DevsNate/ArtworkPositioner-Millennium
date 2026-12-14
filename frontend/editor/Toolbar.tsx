// Reset / Cancel / Done, nothing else, in the corner the user chose
// (bottom right by default). Shared by both editors.
import type { CSSProperties } from 'react';
import { DialogButton, Focusable } from 'millennium';
import type { DoneButtonPosition } from '../core/store';

export type ToolbarProps = {
  position: DoneButtonPosition;
  bigPicture: boolean;
  onDone(): void;
  onCancel(): void;
  onReset(): void;
  onDirection?(direction: 'up' | 'down' | 'left' | 'right', repeat: boolean): void;
  onSecondary?(): void;
  secondaryLabel?: string;
};

const DIRECTIONS: Record<number, 'up' | 'down' | 'left' | 'right'> = { 9: 'up', 10: 'down', 11: 'left', 12: 'right' };

export function toolbarStyle(position: DoneButtonPosition, bigPicture: boolean): CSSProperties {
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
  else if (position.startsWith('bottom_')) style.bottom = gapBottom;
  else {
    style.top = '50%';
    transforms.push('translateY(-50%)');
  }
  if (transforms.length) style.transform = transforms.join(' ');
  return style;
}

export function Toolbar(props: ToolbarProps) {
  return (
    <Focusable
      className={props.bigPicture ? 'ap-toolbar ap-bigpicture' : 'ap-toolbar'}
      style={toolbarStyle(props.position, props.bigPicture)}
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
      <DialogButton className="ap-btn ap-btn-primary" onClick={props.onDone}>Done</DialogButton>
    </Focusable>
  );
}
