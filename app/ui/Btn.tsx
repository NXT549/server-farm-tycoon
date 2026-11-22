// Buttons that send a command (rebuild step 8.4): the view-model's ButtonVM and ChipVM drawn as buttons. A refused
// button looks off (class `disabled`) but still works: pressing it says why, on the feed.
import type { KeyContext } from '../input/keys';
import type { ButtonVM, ChipVM } from '../vm/buttons';
import { send } from './shell';

export function Btn({ c, b, big = false }: { c: KeyContext; b: ButtonVM; big?: boolean }) {
  const cls = [big || b.style === 'primary' ? '' : 'small', b.style ?? '', b.off ? 'disabled' : ''].filter(Boolean).join(' ');
  return (
    <button class={cls} title={b.title} onClick={() => send(c, b.cmd)}>
      {b.label}
    </button>
  );
}

export function Chip({ c, b }: { c: KeyContext; b: ChipVM }) {
  return (
    <button class={`small ${b.active ? 'active' : b.off ? 'disabled' : ''}`} title={b.title} onClick={() => send(c, b.cmd)}>
      {b.label}
    </button>
  );
}
