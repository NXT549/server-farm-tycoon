// The Reports program (rebuild step 8.7's Stats view; a property sheet since V21, DESIGN §27.4): this company's
// numbers, the charts, the DDoS defence and the achievements, one tab each. Records and the growth timeline join in
// M97. The event log is the HQ window's Log. The view-model decides everything; this draws it. The charts are SVG
// (decision RB-L4).
import { Fragment, type ComponentChildren } from 'preact';
import type { KeyContext } from '../../input/keys';
import type { ReportsTab } from '../../view/state';
import { CHART_H, CHART_W, recordsVM, statsVM, timelineVM, type ChartsVM, type StatsVM } from '../../vm/stats';
import type { Game } from '../../../core/index';
import type { History } from '../../view/history';
import { Group, Icon, Tabs } from '../win/kit';

function Chart({ children }: { children: ComponentChildren }) {
  return <svg class="chart" viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none">{children}</svg>;
}

function Charts({ ch }: { ch: ChartsVM }) {
  return (
    <Group caption={ch.title}>
      <div class="row"><span>Income <span class="legend contracts">gigs</span> <span class="legend jobs">games</span></span><span class="mono">{ch.income.now}</span></div>
      <Chart><path class="area-contracts" d={ch.income.contracts} /><path class="area-jobs" d={ch.income.jobs} /></Chart>
      <div class="row" title="Solid: power draw. Dashed: capacity."><span>Power</span><span class="mono">{ch.power.text}</span></div>
      <Chart><polyline class="line-cap" points={ch.power.capacity} /><polyline class="line-draw" points={ch.power.draw} /></Chart>
      <div class="row"><span>Hottest tile</span><span class={`mono ${ch.heat.tone}`}>{ch.heat.text}</span></div>
      <Chart>
        <line class="guide-warn" x1="0" x2={CHART_W} y1={ch.heat.warnY} y2={ch.heat.warnY} />
        <line class="guide-crit" x1="0" x2={CHART_W} y1={ch.heat.critY} y2={ch.heat.critY} />
        <polyline class="line-heat" points={ch.heat.line} />
      </Chart>
      {ch.energy ? (
        <>
          <div class="row" title="How your power was paid for: draw, grid (what you bought) and solar.">
            <span>Energy <span class="legend draw">draw</span> <span class="legend grid">grid</span> <span class="legend solar">solar</span></span>
            <span class="mono">{ch.energy.saved}</span>
          </div>
          <Chart><path class="area-solar" d={ch.energy.solar} /><polyline class="line-draw" points={ch.energy.draw} /><polyline class="line-grid" points={ch.energy.grid} /></Chart>
        </>
      ) : null}
      <div class="row" title="Power Usage Effectiveness: total draw ÷ server draw. 1.00 means every watt reaches a server."><span>PUE</span><span class={`mono ${ch.pue.tone}`}>{ch.pue.text}</span></div>
    </Group>
  );
}

function Overview({ vm }: { vm: StatsVM }) {
  return (
    <Group caption="This company">
      <div class="stat-grid">
        {vm.tiles.map((t) => <div class="stat-tile" key={t.label} title={t.title}><small>{t.label}</small><b class={t.meta ? 'meta-text' : ''}>{t.value}</b></div>)}
      </div>
      <div class="kv" style={{ marginTop: '6px' }}>{vm.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div>{x.v}</div></Fragment>)}</div>
    </Group>
  );
}

function Defence({ d }: { d: NonNullable<StatsVM['defence']> }) {
  return (
    <Group caption={<><Icon id="shield" /> DDoS defence</>}>
      <div class="row"><span>Total</span><b class="mono">{d.total}</b></div>
      <div class="kv">{d.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div>{x.v}</div></Fragment>)}</div>
      {d.status ? <div class={d.status.tone}>{d.status.text}</div> : null}
    </Group>
  );
}

function Achievements({ a }: { a: StatsVM['achievements'] }) {
  return (
    <Group caption={<><Icon id="trophy" /> Achievements {a.got} / {a.total}</>}>
      <div class="lead" style={{ marginTop: 0 }}>Kept across every company you found.</div>
      <div class="listview">
        <table>
          <thead><tr><th style={{ width: '22px' }} /><th>Achievement</th><th>Goal</th></tr></thead>
          <tbody>
            {a.items.map((x) => (
              <tr key={x.name} class={x.done ? '' : 'muted'} title={x.goal}>
                <td>{x.done ? <Icon id="trophy" /> : <Icon id="lock" />}</td>
                <td><b>{x.name}</b></td>
                <td>{x.goal}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Group>
  );
}

/** Records (M97): what the game already keeps, this company's and every company's. */
function Records({ g }: { g: Game }) {
  return (
    <Group caption="Records">
      <div class="kv">{recordsVM(g).map((r) => <Fragment key={r.label}><div class="k" title={r.title}>{r.label}</div><div class="mono">{r.value}</div></Fragment>)}</div>
    </Group>
  );
}

/** The timeline (M97): the milestones since the charts started (a reload starts it fresh, like them). */
function Timeline({ h }: { h: History }) {
  const lines = timelineVM(h);
  return (
    <Group caption="Timeline">
      {lines.length ? (
        <div class="listview">
          <table>
            <thead><tr><th>When</th><th>What</th></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i}><td class="mono">{l.when}</td><td><Icon id={l.icon} /> {l.text}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <div class="muted">Firsts and era moves are written here as they happen (it starts fresh when a save is opened, like the charts).</div>
      )}
    </Group>
  );
}

/** Reports: today's numbers, the charts, records, the timeline, the defence and the achievements, one tab each. */
export function Reports({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = statsVM(c.store.game, c.view.history);
  const tabs: { id: ReportsTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'charts', label: 'Charts' },
    { id: 'records', label: 'Records' },
    { id: 'timeline', label: 'Timeline' },
  ];
  if (vm.defence) tabs.push({ id: 'defence', label: 'Defence' });
  tabs.push({ id: 'achievements', label: `Achievements (${vm.achievements.got})` });
  const want = c.view.reportsTab.value;
  const tab = tabs.some((t) => t.id === want) ? want : 'overview';
  return (
    <div class="prog-pane wide">
      <Tabs tabs={tabs} active={tab} onPick={(t) => (c.view.reportsTab.value = t)}>
        {tab === 'overview' ? (
          <Overview vm={vm} />
        ) : tab === 'charts' ? (
          vm.charts ? <Charts ch={vm.charts} /> : <Group caption="History"><div class="muted">Charts fill in as the clock runs.</div></Group>
        ) : tab === 'records' ? (
          <Records g={c.store.game} />
        ) : tab === 'timeline' ? (
          <Timeline h={c.view.history} />
        ) : tab === 'defence' && vm.defence ? (
          <Defence d={vm.defence} />
        ) : (
          <Achievements a={vm.achievements} />
        )}
      </Tabs>
    </div>
  );
}
