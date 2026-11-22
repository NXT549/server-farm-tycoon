// A two-step button (rebuild step 8.1): the first press arms it, the second does it (app/view/confirm.ts).
import type { ComponentChildren } from 'preact';
import { isArmed, pressConfirm } from '../view/confirm';
import type { View } from '../view/state';

export interface ConfirmButtonProps {
  view: View;
  /** Arms by this key: 'sell:12', 'delete-save'. */
  id: string;
  onConfirm: () => void;
  armedLabel?: string;
  class?: string;
  children: ComponentChildren;
}

export function ConfirmButton({ view, id, onConfirm, armedLabel = 'Sure?', class: cls = '', children }: ConfirmButtonProps) {
  const armed = isArmed(view, id);
  return (
    <button class={`${cls} ${armed ? 'danger' : ''}`.trim()} onClick={() => pressConfirm(view, id) && onConfirm()}>
      {armed ? armedLabel : children}
    </button>
  );
}
