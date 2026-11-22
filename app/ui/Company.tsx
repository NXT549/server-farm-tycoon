// The Company tab (rebuild step 8.7, DESIGN §25.9): Progress, Improve and Stats. The view-models decide everything;
// this draws them. Sell the company opens the rebirth screen, which arrives with the screens (8.9). The charts are
// SVG, as in the legacy (decision RB-L4), not the small canvas ARCHITECTURE.md Part 3 named.
import { Fragment, type ComponentChildren } from 'preact';
import type { KeyContext } from '../input/keys';
import { CHART_H, CHART_W, statsVM, type ChartsVM, type StatsVM } from '../vm/stats';
import type { CompanyView } from '../view/state';
import { improveVM, progressVM, type AutopilotVM, type BankVM, type CallVM, type CourseVM, type ImproveVM, type MoveVM, type ProgressVM, type UpgradeVM } from '../vm/company';
import { Btn } from './Btn';
import { Goal } from './hud/Objective';
import { advanceEra, say, send } from './shell';

const VIEWS: readonly { id: CompanyView; label: string }[] = [
  { id: 'progress', label: 'Progress' },
  { id: 'improve', label: 'Improve' },
  { id: 'stats', label: 'Stats' },
];

const SUB = { fontSize: '12px' } as const;

function Call({ c, call }: { c: KeyContext; call: CallVM }) {
  return (
    <div class="card hero call">
      <div class="row"><span class="title">📜 {call.title}</span><span class="muted mono" title={call.fallback}>{call.hours}h</span></div>
      <div class="voice" style={{ margin: '4px 0 8px' }}>{call.text}</div>
      <div class="call-options">
        {call.options.map((o, i) => (
          <div class="call-option" key={o.label}>
            <button class={`${i === 0 ? 'primary' : ''} block`} onClick={() => send(c, o.cmd)}>{o.label}</button>
            <div class="lead" style={{ margin: '3px 2px 0' }}>{o.summary}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Course({ c, course }: { c: KeyContext; course: NonNullable<ProgressVM['course']> }) {
  return (
    <div class="card hero">
      <div class="title">What is the company for?</div>
      <div class="lead">{course.lead}</div>
      <div class="course-grid">
        {course.options.map((o: CourseVM) => (
          <button key={o.id} class={`course ${o.current ? 'active' : ''} ${o.off ? 'disabled' : ''}`} title={o.title} onClick={() => send(c, o.cmd)}>
            <b>{o.icon} {o.name}</b>
            <span class="voice">{o.line}</span>
            <small>{o.effect}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function Move({ c, m }: { c: KeyContext; m: MoveVM }) {
  return (
    <div class="card">
      <div class="title">{m.title}</div>
      <div class="lead">{m.lead}</div>
      {m.goals.map((g) => <Goal key={g.kind} g={g} />)}
      <div class="actions">
        <button class={`primary ${m.blocked ? 'disabled' : ''}`} title={m.tip} onClick={() => advanceEra(c, m.toNetwork)}>{m.label}</button>
      </div>
    </div>
  );
}

function Autopilot({ c, a }: { c: KeyContext; a: AutopilotVM }) {
  const act = a.action;
  return (
    <div class={`slot ${a.learned ? '' : 'dim'}`}>
      <span class="grow"><b>{a.label}</b><br /><span class="muted" style={SUB}>{a.sub}</span></span>
      {act.k === 'pct' ? (
        <span class="mono muted">{act.pct}%</span>
      ) : act.k === 'always' ? (
        <span class="chip era">always on</span>
      ) : (
        <button class={`small ${act.on ? 'active' : ''}`} onClick={() => send(c, act.cmd)}>{act.on ? 'On' : 'Off'}</button>
      )}
    </div>
  );
}

function Progress({ c, vm }: { c: KeyContext; vm: ProgressVM }) {
  const e = vm.era;
  return (
    <>
      {vm.call ? <Call c={c} call={vm.call} /> : null}
      {vm.course ? <Course c={c} course={vm.course} /> : null}
      <div class="card hero">
        <div class="row"><span class="title">{e.icon} {e.label}</span><span class="muted mono">{e.of}</span></div>
        {e.copy ? (
          <>
            <div class="voice" style={{ margin: '4px 0 6px' }}>{e.copy.line}</div>
            <div class="kv">
              <div class="k">Where</div><div>{e.copy.place}</div>
              <div class="k">The problem</div><div>{e.copy.problem}</div>
              <div class="k">New verb</div><div>{e.copy.verb}</div>
            </div>
          </>
        ) : null}
        {e.debug ? <div class="warn-text">Debug: everything unlocked</div> : null}
      </div>
      {vm.move ? <Move c={c} m={vm.move} /> : null}
      {vm.autopilots ? (
        <div class="card">
          <div class="row"><span class="title">Autopilots</span><span class="mono muted" title="What running autopilots cost">{vm.autopilots.fee}</span></div>
          <div class="lead">{vm.autopilots.lead}</div>
          {vm.autopilots.rows.map((a) => <Autopilot key={a.id} c={c} a={a} />)}
        </div>
      ) : null}
      <div class="card">
        <div class="title">Tech</div>
        <div class="lead">Nothing is bought off a list: you learn new kit by living through its problem.</div>
        {vm.ideas.length ? vm.ideas.map((i) => (
          <div class="goal" key={i.label}>
            <div class="row">
              <span>💡 {i.label}{i.later ? <> <span class="chip">{i.later}</span></> : null}</span>
              <span class="mono muted">{Math.floor(i.pct)}%</span>
            </div>
            <div class="lead" style={{ margin: '1px 0 0' }}>{i.hint}</div>
            <div class="bar accent"><div style={{ width: `${i.pct}%` }} /></div>
          </div>
        )) : <div class="muted">Nothing left to learn right now.</div>}
        <h4>Learned</h4>
        <div class="chips">{vm.learned.map((t) => <span key={t.label} class="chip" title={t.lesson}>{t.label}</span>)}</div>
      </div>
    </>
  );
}

function Upgrade({ c, u }: { c: KeyContext; u: UpgradeVM }) {
  const act = u.action;
  return (
    <div class={`slot ${u.locked ? 'dim' : ''}`}>
      <span class="grow">{u.label} <span class="mono accent-text">{u.pips}</span><br /><span class="muted" style={SUB}>{u.sub}</span></span>
      {act.k === 'era' ? <span class="chip">{act.text}</span> : act.k === 'max' ? <span class="pos">Max</span> : <Btn c={c} b={act.b} />}
    </div>
  );
}

function Bank({ c, b }: { c: KeyContext; b: BankVM }) {
  if (b.loan) {
    return (
      <div class="card">
        <div class="row"><span class="title">🏦 {b.who}</span><span class="mono">{b.loan.owed} to go</span></div>
        <div class="bar"><div style={{ width: `${b.loan.paidPct}%` }} /></div>
        <div class="lead">{b.loan.lead}</div>
        <div class="actions"><Btn c={c} b={b.loan.repay} /></div>
      </div>
    );
  }
  return b.offer ? (
    <div class="card">
      <div class="title">🏦 {b.who}</div>
      <div class="lead">{b.offer.lead}</div>
      <div class="actions"><Btn c={c} b={b.offer.take} /></div>
      <div class="lead">{b.offer.ladder}</div>
    </div>
  ) : null;
}

function Improve({ c, vm }: { c: KeyContext; vm: ImproveVM }) {
  const s = vm.sell;
  const sell = (): void => {
    if (!s) return;
    say(c.view, s.off ? 'warn' : 'info', s.off ? s.title : 'The sale screen is built in step 8.9 of the rebuild. The old game at /legacy.html has it.');
  };
  return (
    <>
      <div class="card">
        <div class="title">Improvements</div>
        <div class="lead">Make what you already own better, level by level. They last for this company.</div>
        {vm.upgrades.map((u) => <Upgrade key={u.id} c={c} u={u} />)}
      </div>
      <Bank c={c} b={vm.bank} />
      {s ? (
        <div class="card">
          <div class="row"><span class="title">Step away</span><span class="mono meta-text">◆ {s.points}</span></div>
          <div class="lead">{s.lead}</div>
          <div class="actions"><button class={`small ${s.off ? 'disabled' : ''}`} title={s.title} onClick={sell}>{s.label}</button></div>
        </div>
      ) : null}
    </>
  );
}

function Chart({ children }: { children: ComponentChildren }) {
  return <svg class="chart" viewBox={`0 0 ${CHART_W} ${CHART_H}`} preserveAspectRatio="none">{children}</svg>;
}

function Charts({ ch }: { ch: ChartsVM }) {
  return (
    <div class="card">
      <div class="title">{ch.title}</div>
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
    </div>
  );
}

function Stats({ vm }: { vm: StatsVM }) {
  const d = vm.defence;
  return (
    <>
      <div class="card">
        <div class="stat-grid">
          {vm.tiles.map((t) => <div class="stat-tile" key={t.label} title={t.title}><small>{t.label}</small><b class={t.meta ? 'meta-text' : ''}>{t.value}</b></div>)}
        </div>
        <div class="kv" style={{ marginTop: '8px' }}>{vm.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div>{x.v}</div></Fragment>)}</div>
      </div>
      {vm.charts ? <Charts ch={vm.charts} /> : <div class="card"><div class="title">History</div><div class="muted">Charts fill in as the clock runs.</div></div>}
      {d ? (
        <div class="card">
          <div class="row"><span class="title">DDoS defence</span><span class="mono">{d.total}</span></div>
          <div class="kv">{d.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div>{x.v}</div></Fragment>)}</div>
          {d.status ? <div class={d.status.tone}>{d.status.text}</div> : null}
        </div>
      ) : null}
      <div class="card">
        <div class="title">Event log</div>
        {vm.log.length ? vm.log.map((l, i) => <div class="slot" key={`${i}:${l.when}`}><span class="mono muted">{l.when}</span><span class="grow">{l.text}</span></div>) : <div class="muted">Quiet so far.</div>}
      </div>
      <details class="card achievements-card">
        <summary><span class="title" style={{ color: 'var(--text)' }}>Achievements</span> <span class="mono muted">{vm.achievements.got} / {vm.achievements.total}</span></summary>
        <div class="lead">Kept across every company you found.</div>
        <div class="ach-list">
          {vm.achievements.items.map((a) => (
            <div key={a.name} class={`ach ${a.done ? 'done' : ''}`} title={a.goal}>
              <span>{a.done ? '🏆' : '·'}</span>
              <span class="grow"><b>{a.name}</b><br /><span class="muted">{a.goal}</span></span>
            </div>
          ))}
        </div>
      </details>
    </>
  );
}

export function Company({ c }: { c: KeyContext }) {
  const g = c.store.game;
  const v = c.view.companyView.value;
  return (
    <>
      <div class="subnav seg" style={{ display: 'flex' }}>
        {VIEWS.map((x) => <button key={x.id} class={`small ${v === x.id ? 'active' : ''}`} onClick={() => (c.view.companyView.value = x.id)}>{x.label}</button>)}
      </div>
      {v === 'improve' ? (
        <Improve c={c} vm={improveVM(g)} />
      ) : v === 'stats' ? (
        <Stats vm={statsVM(g, c.view.history)} />
      ) : (
        <Progress c={c} vm={progressVM(g)} />
      )}
    </>
  );
}
