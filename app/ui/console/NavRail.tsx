// The nav rail (DESIGN §30.2, decision LK1): seven places down the left, each an icon over its label, with a dot
// when something there wants you; Help under them. Company takes in the Dashboard, the Bank and Reports.
import type { KeyContext } from '../../input/keys';
import { navOf, navVM, shownProgram } from '../../vm/tabs';
import { setProgram } from '../shell';
import { Icon } from '../kit';

export function NavRail({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const v = c.view;
  const here = navOf(shownProgram(g, v.program.value));
  return (
    <nav class="navrail" aria-label="Programs">
      <div class="nav-items">
        {navVM(g).map((n) => (
          <button key={n.id} data-tut={`program-${n.id}`} class={`nav-item ${n.id === here ? 'active' : ''}`} title={n.title} aria-current={n.id === here ? 'page' : undefined} onClick={() => setProgram(v, n.home)}>
            <Icon id={n.icon} />
            <span class="nav-label">{n.label}</span>
            {n.badge ? <span class={`nav-dot ${n.badge === 'bad' ? 'bad' : ''}`} /> : null}
          </button>
        ))}
      </div>
      <div class="nav-foot">
        <button class="nav-item" title="The Handbook (B, F1)" onClick={() => c.actions.openHandbook()}>
          <Icon id="help" />
          <span class="nav-label">Help</span>
        </button>
      </div>
    </nav>
  );
}
