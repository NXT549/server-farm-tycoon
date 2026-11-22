// The objective card (rebuild step 8.2): the era, the next turning point, the one primary action.
import type { KeyContext } from '../../input/keys';
import { formatNumber } from '../../text/format';
import { objectiveVM, type GoalVM } from '../../vm/hud';
import { advanceEra } from '../shell';

export function Goal({ g }: { g: GoalVM }) {
  const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
  return (
    <div class="goal">
      <div class="row">
        <span><span class={`check ${g.met ? 'done' : ''}`}>{g.met ? '✓' : ''}</span>{g.label}</span>
        <span class={`mono ${g.met ? 'pos' : 'muted'}`}>{formatNumber(Math.min(g.have, g.need))} / {formatNumber(g.need)}</span>
      </div>
      {g.met ? null : <div class="bar accent"><div style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}

export function Objective({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = objectiveVM(c.store.game);
  if (!vm) return <div id="objective" />;
  const open = c.view.objectiveOpen.value;
  const b = vm.body;
  return (
    <div id="objective">
      <div class="glass">
        <div class="obj-head">
          <span class="ic">{vm.icon}</span>
          <span class="grow"><b>{vm.name}</b><small>{vm.next}</small></span>
          <button class="icon" title={open ? 'Fold' : 'Show the goals'} onClick={() => (c.view.objectiveOpen.value = !open)}>{open ? '▾' : '▸'}</button>
        </div>
        {!open ? null : b.kind === 'move' ? (
          <div class="obj-next">
            <div class="label">To move on</div>
            {b.goals.map((g) => <Goal key={g.kind} g={g} />)}
            <div class="actions">
              <button class={`primary ${b.blocked ? 'disabled' : ''}`} title={b.title} onClick={() => advanceEra(c, b.toNetwork)}>{b.label}</button>
            </div>
          </div>
        ) : b.kind === 'won' ? (
          <div class="obj-next"><div class="label">It runs itself</div><div class="lead">You won. Steer the company with its Course in the Company tab, or sell it and start again.</div></div>
        ) : (
          <div class="obj-next">
            <div class="label">The finish line</div>
            <div class="goal">
              <div class="row"><span>Lifetime earnings</span><span class="mono">{b.lifetime} / {b.target}</span></div>
              <div class="bar accent"><div style={{ width: `${b.pct}%` }} /></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
