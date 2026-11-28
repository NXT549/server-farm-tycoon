// v2.0's Company tab (rebuild step 8.7) split into programs for the Windows 98 desktop (DESIGN §27.4): the
// Dashboard (the era, the move, Founder's Calls, the Course, autopilots, alerts, Step away), Research (what you are
// about to learn and what you have), Upgrades, Bank and Reports. The view-models decide everything; this draws
// them. The charts are SVG (decision RB-L4).
import { Fragment, type ComponentChildren } from 'preact';
import type { KeyContext } from '../../input/keys';
import { CHART_H, CHART_W, statsVM, type ChartsVM, type StatsVM } from '../../vm/stats';
import { improveVM, progressVM, type AutopilotVM, type BankVM, type CallVM, type CourseVM, type MoveVM, type UpgradeVM } from '../../vm/company';
import { alertsVM, objectiveVM } from '../../vm/hud';
import { Btn } from '../Btn';
import { AlertRow, Goal } from '../parts';
import { advanceEra, say, send, showScreen } from '../shell';
import { Group, Icon, Lcd, Progress, Rich, tip } from '../win/kit';
import { formatNumber } from '../../text/format';
import { playersOnline } from '../../vm/hud';

function Call({ c, call }: { c: KeyContext; call: CallVM }) {
  return (
    <Group caption={<><Icon id="scroll" /> Founder's Call</>} class="call">
      <div class="row"><b><Rich text={call.title} /></b><span class="muted mono" title={tip(call.fallback)}>{call.hours}h left</span></div>
      <div class="voice"><Rich text={call.text} /></div>
      <div class="call-options">
        {call.options.map((o, i) => (
          <div class="call-option" key={o.label}>
            <button class={i === 0 ? 'primary' : ''} onClick={() => send(c, o.cmd)}><Rich text={o.label} /></button>
            <div class="lead" style={{ margin: '3px 2px 0' }}><Rich text={o.summary} /></div>
          </div>
        ))}
      </div>
    </Group>
  );
}

function Course({ c, course }: { c: KeyContext; course: NonNullable<ReturnType<typeof progressVM>['course']> }) {
  return (
    <Group caption="What is the company for?">
      <div class="lead">{course.lead}</div>
      <div class="course-grid">
        {course.options.map((o: CourseVM) => (
          <button key={o.id} class={`course ${o.current ? 'active' : ''} ${o.off ? 'disabled' : ''}`} title={tip(o.title)} onClick={() => send(c, o.cmd)}>
            <b><Icon id={o.icon} /> {o.name}</b>
            <span class="voice">{o.line}</span>
            <small>{o.effect}</small>
          </button>
        ))}
      </div>
    </Group>
  );
}

function Move({ c, m }: { c: KeyContext; m: MoveVM }) {
  return (
    <Group caption={<><Icon id={m.icon} /> {m.title}</>}>
      <div class="lead">{m.lead}</div>
      {m.goals.map((g) => <Goal key={g.kind} g={g} />)}
      <div class="actions">
        <button class={m.blocked ? 'disabled' : 'primary'} title={tip(m.tip)} onClick={() => advanceEra(c, m.toNetwork)}>{m.label}</button>
      </div>
    </Group>
  );
}

function Autopilot({ c, a }: { c: KeyContext; a: AutopilotVM }) {
  const act = a.action;
  return (
    <div class={`slot ${a.learned ? '' : 'dim'}`}>
      <span class="grow"><b>{a.label}</b><br /><span class="muted">{a.sub}</span></span>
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

function StepAway({ c }: { c: KeyContext }) {
  const s = improveVM(c.store.game).sell;
  if (!s) return null;
  const sell = (): void => {
    // A refused sale says why, as the legacy open-rebirth toast did.
    if (s.off) say(c.view, 'warn', s.title);
    else showScreen(c.view, 'rebirth');
  };
  return (
    <Group caption="Step away">
      <div class="row"><span class="lead" style={{ margin: 0 }}>{s.lead}</span><b class="meta-text mono">◆ {s.points}</b></div>
      <div class="actions"><button class={`small ${s.off ? 'disabled' : ''}`} title={tip(s.title)} onClick={sell}>{s.label}</button></div>
    </Group>
  );
}

/** The Dashboard: where the company stands, what moves it on, and what needs you. */
export function Dashboard({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const vm = progressVM(g);
  const o = objectiveVM(g);
  const alerts = alertsVM(g);
  const e = vm.era;
  const live = g.world.studio.games.length > 0;
  return (
    <div class="prog-pane">
      <div class="prog-head">
        <Icon id={e.icon} big />
        <div class="grow">
          <b style={{ fontSize: '13px' }}>{e.label}</b>
          <div class="muted">Era {e.of}{o ? ` · ${o.next}` : ''}</div>
        </div>
        <Lcd title={live ? 'Players online across your games' : 'Cash in hand'}>
          <div class="big">{live ? formatNumber(playersOnline(g)) : formatNumber(Math.floor(g.world.cash))}</div>
          <div class="dim">{live ? 'players online' : 'dollars in hand'}</div>
        </Lcd>
      </div>
      {vm.call ? <Call c={c} call={vm.call} /> : null}
      {alerts.length ? (
        <Group caption="Needs you">
          <div class="stats-sec alerts" style={{ margin: 0 }}>{alerts.map((a) => <AlertRow key={a.text} c={c} a={a} />)}</div>
        </Group>
      ) : null}
      {vm.course ? <Course c={c} course={vm.course} /> : null}
      {e.copy ? (
        <Group caption="Where you are">
          <div class="voice" style={{ margin: '0 0 4px' }}>{e.copy.line}</div>
          <div class="kv">
            <div class="k">Where</div><div>{e.copy.place}</div>
            <div class="k">The problem</div><div>{e.copy.problem}</div>
            <div class="k">New verb</div><div>{e.copy.verb}</div>
          </div>
          {e.debug ? <div class="warn-text">Debug: everything unlocked</div> : null}
        </Group>
      ) : null}
      {vm.move ? <Move c={c} m={vm.move} /> : null}
      {vm.autopilots ? (
        <Group caption="Autopilots">
          <div class="row"><span class="lead" style={{ margin: 0 }}>{vm.autopilots.lead}</span><span class="mono muted" title="What running autopilots cost">{vm.autopilots.fee}</span></div>
          {vm.autopilots.rows.map((a) => <Autopilot key={a.id} c={c} a={a} />)}
        </Group>
      ) : null}
      <StepAway c={c} />
    </div>
  );
}

/** Research: the next breakthroughs and what has been learned (staff and queues arrive in M94). */
export function Research({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = progressVM(c.store.game);
  return (
    <div class="prog-pane ideas">
      <Group caption={<><Icon id="idea" /> Next breakthroughs</>}>
        <div class="lead">Nothing is bought off a list: you learn new kit by living through its problem.</div>
        {vm.ideas.length ? vm.ideas.map((i) => (
          <div class="goal" key={i.label}>
            <div class="row">
              <span><b>{i.label}</b>{i.later ? <> <span class="chip">{i.later}</span></> : null}</span>
              <span class="mono muted">{Math.floor(i.pct)}%</span>
            </div>
            <div class="lead" style={{ margin: '1px 0 0' }}>{i.hint}</div>
            <Progress pct={i.pct} />
          </div>
        )) : <div class="muted">Nothing left to learn right now.</div>}
      </Group>
      <Group caption="Learned">
        <div class="chips">{vm.learned.map((t) => <span key={t.label} class="chip" title={tip(t.lesson)}>{t.label}</span>)}</div>
      </Group>
    </div>
  );
}

function Upgrade({ c, u }: { c: KeyContext; u: UpgradeVM }) {
  const act = u.action;
  return (
    <div class={`slot ${u.locked ? 'dim' : ''}`}>
      <span class="grow">{u.label} <span class="mono accent-text">{u.pips}</span><br /><span class="muted">{u.sub}</span></span>
      {act.k === 'era' ? <span class="chip">{act.text}</span> : act.k === 'max' ? <span class="pos">Max</span> : <Btn c={c} b={act.b} />}
    </div>
  );
}

/** Upgrades: the Improvements, level by level. */
export function Upgrades({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = improveVM(c.store.game);
  return (
    <div class="prog-pane">
      <Group caption="Improvements">
        <div class="lead">Make what you already own better, level by level. They last for this company.</div>
        {vm.upgrades.map((u) => <Upgrade key={u.id} c={c} u={u} />)}
      </Group>
    </div>
  );
}

function BankBody({ c, b }: { c: KeyContext; b: BankVM }) {
  if (b.loan) {
    return (
      <Group caption={<><Icon id="bank" /> {b.who}</>}>
        <div class="row"><span>Still owed</span><b class="mono">{b.loan.owed}</b></div>
        <Progress pct={b.loan.paidPct} title={`${b.loan.paidPct}% repaid`} />
        <div class="lead">{b.loan.lead}</div>
        <div class="actions"><Btn c={c} b={b.loan.repay} /></div>
      </Group>
    );
  }
  return b.offer ? (
    <Group caption={<><Icon id="bank" /> {b.who}</>}>
      <div class="lead">{b.offer.lead}</div>
      <div class="actions"><Btn c={c} b={b.offer.take} /></div>
      <div class="lead muted">{b.offer.ladder}</div>
    </Group>
  ) : (
    <Group caption={<><Icon id="bank" /> {b.who}</>}><div class="muted">Nothing to borrow right now.</div></Group>
  );
}

/** Bank: borrowing and paying back. */
export function Bank({ c }: { c: KeyContext }) {
  c.store.rev.value;
  return <div class="prog-pane"><BankBody c={c} b={improveVM(c.store.game).bank} /></div>;
}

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

function StatsBody({ vm }: { vm: StatsVM }) {
  const d = vm.defence;
  return (
    <>
      <Group caption="This company">
        <div class="stat-grid">
          {vm.tiles.map((t) => <div class="stat-tile" key={t.label} title={tip(t.title)}><small>{t.label}</small><b class={t.meta ? 'meta-text' : ''}>{t.value}</b></div>)}
        </div>
        <div class="kv" style={{ marginTop: '6px' }}>{vm.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div><Rich text={x.v} /></div></Fragment>)}</div>
      </Group>
      {vm.charts ? <Charts ch={vm.charts} /> : <Group caption="History"><div class="muted">Charts fill in as the clock runs.</div></Group>}
      {d ? (
        <Group caption={<><Icon id="shield" /> DDoS defence</>}>
          <div class="row"><span>Total</span><b class="mono">{d.total}</b></div>
          <div class="kv">{d.kv.map((x) => <Fragment key={x.k}><div class="k">{x.k}</div><div>{x.v}</div></Fragment>)}</div>
          {d.status ? <div class={d.status.tone}>{d.status.text}</div> : null}
        </Group>
      ) : null}
      <Group caption={<><Icon id="trophy" /> Achievements {vm.achievements.got} / {vm.achievements.total}</>}>
        <div class="lead">Kept across every company you found.</div>
        <div class="ach-list">
          {vm.achievements.items.map((a) => (
            <div key={a.name} class={`ach ${a.done ? 'done' : ''}`} title={tip(a.goal)}>
              {a.done ? <Icon id="trophy" /> : <span style={{ width: '16px', display: 'inline-block' }} />}
              <span class="grow"><b>{a.name}</b><br /><span class="muted">{a.goal}</span></span>
            </div>
          ))}
        </div>
      </Group>
    </>
  );
}

/** Reports: today's numbers, the charts, the defence and the achievements. The event log is the HQ window's Log. */
export function Reports({ c }: { c: KeyContext }) {
  c.store.rev.value;
  return <div class="prog-pane"><StatsBody vm={statsVM(c.store.game, c.view.history)} /></div>;
}
