// The context rail (DESIGN §30.2, decision LK1), down the right of the console: the next goal with its move button,
// what needs you (each alert with its fix), the room's selection while the Server Room is open (or the room at a
// glance), and the Log. On a phone it is a sheet (./Phone.tsx).
import type { KeyContext } from '../../input/keys';
import { formatNumber } from '../../text/format';
import { statisticsVM } from '../../vm/statistics';
import { shownProgram } from '../../vm/tabs';
import { AlertRow } from '../parts';
import { advanceEra } from '../shell';
import { Check, Icon, Meter } from '../kit';
import { RoomSide } from '../programs/RoomSide';
import { Log } from './Log';

const PERCENT = 100;

/** The next era's goals and the button that moves you on; or, at the end, what is left. */
export function NextGoal({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = statisticsVM(c.store.game);
  const o = vm.objective;
  if (!o) return null;
  return (
    <section class="sec goal-card" data-tut="stat-next">
      <h3 class="sec-cap">
        {o.nextIcon ? <Icon id={o.nextIcon} /> : <Icon id="flag" />}
        <span>{o.body.kind === 'move' ? o.next : o.body.kind === 'won' ? 'It runs itself' : 'The finish line'}</span>
      </h3>
      {o.body.kind === 'move' ? (
        <>
          {o.body.goals.map((g) => (
            <div class={`goal-row ${g.met ? 'met' : ''}`} key={g.kind} title={`${formatNumber(Math.min(g.have, g.need))} of ${formatNumber(g.need)}`}>
              <Check on={g.met} />
              <span class="grow">{g.label}</span>
              <span class="have">{g.met ? 'done' : `${formatNumber(Math.min(g.have, g.need))} / ${formatNumber(g.need)}`}</span>
              {g.met ? null : <Meter pct={g.need > 0 ? (PERCENT * Math.min(g.have, g.need)) / g.need : PERCENT} slim />}
            </div>
          ))}
          <button class={`move-btn ${o.body.blocked ? 'disabled' : 'primary'}`} title={o.body.title} onClick={() => advanceEra(c, o.body.kind === 'move' && o.body.toNetwork)}>
            {o.body.label}
          </button>
        </>
      ) : o.body.kind === 'won' ? (
        <div class="muted">You won. Steer it with its Course in Company, or sell it and start again.</div>
      ) : (
        <>
          <div class="row"><span class="muted">Lifetime</span><span class="num">{o.body.lifetime} / {o.body.target}</span></div>
          <Meter pct={o.body.pct} slim />
        </>
      )}
    </section>
  );
}

/** What needs you now: the bankruptcy countdown, then up to three alerts, each with its fix. */
export function Alerts({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = statisticsVM(c.store.game);
  if (!vm.banner && vm.alerts.length === 0) return null;
  return (
    <section class="sec alerts" role="alert">
      {vm.banner ? <div class="alert-row bad"><Icon id="error" /><span class="txt">{vm.banner}</span></div> : null}
      {vm.alerts.map((a) => <AlertRow key={a.text} c={c} a={a} />)}
    </section>
  );
}

export function ContextRail({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const room = shownProgram(c.store.game, c.view.program.value) === 'room';
  return (
    <aside class={`rail ${room ? 'with-room' : ''}`} aria-label="What needs you">
      <div class="rail-top">
        <NextGoal c={c} />
        <Alerts c={c} />
        {room ? <RoomSide c={c} /> : null}
      </div>
      <Log c={c} />
    </aside>
  );
}
