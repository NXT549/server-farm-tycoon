// The Statistics window (DESIGN §27.4, decision RB-L7): up to three alerts with their fixes, the next era's goals with
// the move button, then the company, clients, machines, automation and the network, always down the right of the
// desktop. The next era comes first since M109 (decision UI2): below the rest it fell out of sight at 1280×720.
// app/vm/statistics.ts decides everything; this draws it.
import type { KeyContext } from '../../input/keys';
import { statisticsVM } from '../../vm/statistics';
import { AlertRow } from '../parts';
import { advanceEra } from '../shell';
import { Check, Icon, Progress, Window } from '../win/kit';
import { formatNumber } from '../../text/format';

export function StatisticsWindow({ c, onMin }: { c: KeyContext; onMin?: () => void }) {
  c.store.rev.value;
  const vm = statisticsVM(c.store.game);
  const o = vm.objective;
  return (
    <Window title="Statistics" icon="chart" class="stats" {...(onMin ? { onMin } : {})}>
      {vm.banner || vm.alerts.length ? (
        <div class="stats-sec alerts" role="alert">
          {vm.banner ? <div class="alert-row bad"><Icon id="error" /><span class="txt">{vm.banner}</span></div> : null}
          {vm.alerts.map((a) => <AlertRow key={a.text} c={c} a={a} />)}
        </div>
      ) : null}
      {o ? (
        <div class="stats-sec" data-tut="stat-next">
          <div class="stats-head"><span>{o.body.kind === 'move' ? o.next.toUpperCase() : o.body.kind === 'won' ? 'IT RUNS ITSELF' : 'THE FINISH LINE'}</span>{o.nextIcon ? <Icon id={o.nextIcon} /> : <Icon id="flag" />}</div>
          {o.body.kind === 'move' ? (
            <>
              {o.body.goals.map((g) => (
                <div class="goal-row" key={g.kind} title={`${formatNumber(Math.min(g.have, g.need))} of ${formatNumber(g.need)}`}>
                  <Check on={g.met} />
                  <span class="grow">{g.label}</span>
                  <span class="have mono">{g.met ? '' : `${formatNumber(Math.min(g.have, g.need))}/${formatNumber(g.need)}`}</span>
                </div>
              ))}
              <button class={`move-btn ${o.body.blocked ? 'disabled' : 'primary'}`} title={o.body.title} onClick={() => advanceEra(c, o.body.kind === 'move' && o.body.toNetwork)}>
                {o.body.label}
              </button>
            </>
          ) : o.body.kind === 'won' ? (
            <div class="muted">You won. Steer it with its Course on the Dashboard, or sell it and start again.</div>
          ) : (
            <>
              <div class="stats-row"><span>Lifetime:</span><span class="mono">{o.body.lifetime} / {o.body.target}</span></div>
              <Progress pct={o.body.pct} slim />
            </>
          )}
        </div>
      ) : null}
      {vm.sections.map((s) => (
        <div class="stats-sec" key={s.id} data-tut={`stat-${s.id}`}>
          <div class="stats-head"><span>{s.head}</span><Icon id={s.icon} /></div>
          {s.rows.map((r) => (
            <div class="stats-row" key={r.label} title={r.title}>
              <span>{r.label}</span>
              <b class={r.tone ?? ''}>{r.value}</b>
            </div>
          ))}
          {s.meter ? (
            <div title={s.meter.title} data-tut="stat-power">
              <div class="stats-row"><span>Power:</span><span>{vm.top.power.text}</span></div>
              <Progress pct={s.meter.pct} tone={s.meter.tone} slim />
            </div>
          ) : null}
        </div>
      ))}
    </Window>
  );
}
