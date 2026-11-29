// Buttons that send a command (rebuild step 8.4): the view-model's ButtonVM and ChipVM drawn as Windows 98 buttons.
// A refused button looks off (class `disabled`) but still works: pressing it says why, in the Log.
import type { KeyContext } from '../input/keys';
import type { ButtonVM, ChipVM } from '../vm/buttons';
import { tutKey } from '../vm/tutorial';
import { send } from './shell';
import { Icon } from './win/kit';

export function Btn({ c, b, big = false }: { c: KeyContext; b: ButtonVM; big?: boolean }) {
  const cls = [big || b.style === 'primary' ? '' : 'small', b.style === 'primary' ? 'primary' : b.style === 'danger' ? 'danger' : '', b.off ? 'disabled' : ''].filter(Boolean).join(' ');
  return (
    <button class={cls} data-tut={tutKey(b.cmd)} title={b.title} onClick={() => send(c, b.cmd)}>
      {b.icon ? <Icon id={b.icon} /> : null}
      <span>{b.label}</span>
    </button>
  );
}

export function Chip({ c, b }: { c: KeyContext; b: ChipVM }) {
  return (
    <button class={`small ${b.active ? 'active' : b.off ? 'disabled' : ''}`} data-tut={tutKey(b.cmd)} title={b.title} onClick={() => send(c, b.cmd)}>
      {b.icon ? <Icon id={b.icon} /> : null}
      <span>{b.label}</span>
    </button>
  );
}
