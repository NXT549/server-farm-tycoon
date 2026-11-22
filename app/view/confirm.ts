// The two-step button (rebuild step 8.1): one `confirm` string in the view replaces the old UI's nine armed
// flags. A press arms it with the button's own key; a second press on the same key confirms; anything else the
// player does (another button, Esc, picking up a tool) disarms, because it sets `confirm` to something else.
import type { View } from './state';

/** True when this press confirms an armed button; otherwise arms it and returns false. */
export function pressConfirm(v: View, key: string): boolean {
  if (v.confirm.value === key) {
    v.confirm.value = null;
    return true;
  }
  v.confirm.value = key;
  return false;
}

export function isArmed(v: View, key: string): boolean {
  return v.confirm.value === key;
}
