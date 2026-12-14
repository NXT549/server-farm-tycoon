// v2.0's Company tab (rebuild step 8.7), split into programs for V21 and gathered again under the console's Company
// (DESIGN §30.2): its Overview (the old Dashboard: the era, the company at a glance, the move, Founder's Calls, the
// Course, scripts, Step away), Upgrades and the Bank.
// Research (programs/Research.tsx, M94) and Reports (programs/Reports.tsx) have files of their own. The view-models
// decide everything; this draws them.
import type { KeyContext } from '../../input/keys';
import { improveVM, progressVM, type BankVM, type CallVM, type CourseVM, type MoveVM, type ScriptsSummaryVM, type UpgradeVM } from '../../vm/company';
import { objectiveVM } from '../../vm/hud';
import { Btn } from '../Btn';
import { Goal, PaneCols } from '../parts';
import { advanceEra, say, send, setProgram, showScreen } from '../shell';
import { projectsVM } from '../../vm/network';
import { Section, Icon, Meter, Stat } from '../kit';
import { statisticsVM } from '../../vm/statistics';
import { formatNumber } from '../../text/format';
import { loadNow } from '../../vm/hud';

function Call({ c, call }: { c: KeyContext; call: CallVM }) {
  return (
    <Section caption={<><Icon id="scroll" /> Founder's Call</>} class="call">
      <div class="row"><b>{call.title}</b><span class="muted mono" title={call.fallback}>{call.hours}h left</span></div>
      <div class="voice">{call.text}</div>
      <div class="call-options">
        {call.options.map((o, i) => (
          <div class="call-option" key={o.label}>
            <button class={i === 0 ? 'primary' : ''} onClick={() => send(c, o.cmd)}>{o.label}</button>
            <div class="lead" style={{ margin: '3px 2px 0' }}>{o.summary}</div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Course({ c, course }: { c: KeyContext; course: NonNullable<ReturnType<typeof progressVM>['course']> }) {
  return (
    <Section caption="What is the company for?">
      <div class="lead">{course.lead}</div>
      <div class="course-grid">
        {course.options.map((o: CourseVM) => (
          <button key={o.id} class={`course ${o.current ? 'active' : ''} ${o.off ? 'disabled' : ''}`} title={o.title} onClick={() => send(c, o.cmd)}>
            <b><Icon id={o.icon} /> {o.name}</b>
            <span class="voice">{o.line}</span>
            <small>{o.effect}</small>
          </button>
        ))}
      </div>
    </Section>
  );
}

function Move({ c, m }: { c: KeyContext; m: MoveVM }) {
  return (
    <Section caption={<><Icon id={m.icon} /> {m.title}</>}>
      <div class="lead">{m.lead}</div>
      {m.goals.map((g) => <Goal key={g.kind} g={g} />)}
      <div class="actions">
        <button class={m.blocked ? 'disabled' : 'primary'} title={m.tip} onClick={() => advanceEra(c, m.toNetwork)}>{m.label}</button>
      </div>
    </Section>
  );
}

/** How far the company runs itself (V22, DESIGN §28.6); the scripts themselves are in the Automation program. */
function Scripts({ c, s }: { c: KeyContext; s: ScriptsSummaryVM }) {
  return (
    <Section caption="Automation">
      <div class="row"><span class="lead" style={{ margin: 0 }}>{s.lead}</span></div>
      <div class="row">
        <span title="Every learned script's level, added up. Every script at its last level in Autonomy puts the lights out.">Automation level <b class="mono">{s.level}</b></span>
        <span title="The share of yesterday's chores your scripts did">Hands-off <b class="mono">{s.handsOff}</b></span>
        <span class="muted mono" title="What running scripts cost">{s.fee}</span>
      </div>
      <Meter pct={s.levelPct} slim title={`Toward lights out: automation level ${s.level}`} />
      <div class="row"><span class="muted">{s.running}</span></div>
      {s.waiting ? <div class="warn-text">{s.waiting}</div> : null}
      <div class="actions">
        <button class="small" title="Automation: your scripts, their levels, and what they did" onClick={() => setProgram(c.view, 'automation')}>
          <Icon id="tasks" /> Open Automation
        </button>
      </div>
    </Section>
  );
}

function StepAway({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const s = improveVM(c.store.game).sell;
  if (!s) return null;
  const sell = (): void => {
    // A refused sale says why, as the legacy open-rebirth toast did.
    if (s.off) say(c.view, 'warn', s.title);
    else showScreen(c.view, 'rebirth');
  };
  return (
    <Section caption="Step away">
      <div class="row"><span class="lead" style={{ margin: 0 }}>{s.lead}</span><b class="meta-text mono">◆ {s.points}</b></div>
      <div class="actions"><button class={`small ${s.off ? 'disabled' : ''}`} title={s.title} onClick={sell}>{s.label}</button></div>
    </Section>
  );
}

/** The Dashboard: where the company stands, what moves it on, and what needs you. */
/**
 * The last era's goal (M96, DESIGN §27.8.4, v2.2's L59): the projects on the globe, built or not, and the way to
 * Network › Projects.
 */
function Legacy({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const projects = projectsVM(c.store.game);
  const open = (): void => {
    c.view.networkTab.value = 'projects';
    setProgram(c.view, 'network');
  };
  return (
    <Section caption={<><Icon id="globe" /> The legacy</>}>
      <div class="lead" style={{ margin: '0 0 4px' }}>The company runs itself now. What it leaves behind is the network it built round the world.</div>
      {projects.map((p) => (
        <div class="row" key={p.id}>
          <span><b>{p.label}</b> <span class="muted">{p.effect}</span></span>
          <span class={p.state === 'built' ? 'pos' : 'muted'}>{p.state === 'built' ? 'Built' : p.state === 'building' ? `${p.pct}%` : p.state === 'locked' ? 'Later' : 'Not yet'}</span>
        </div>
      ))}
      <div class="actions"><button onClick={open}><Icon id="network" /> Projects…</button></div>
    </Section>
  );
}

export function Dashboard({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const vm = progressVM(g);
  const o = objectiveVM(g);
  const e = vm.era;
  const now = loadNow(g);
  const live = now.hosted;
  const glance = statisticsVM(g).sections;
  return (
    <div class="prog-pane cols">
      <div class="prog-head">
        <span class="era-mark"><Icon id={e.icon} big /></span>
        <div class="grow">
          <h2>{e.label}</h2>
          <div class="muted">Era {e.of}{o ? ` · ${o.next}` : ''}</div>
        </div>
        <Stat class="hero" label={live ? 'Compute served' : 'Cash in hand'} value={live ? formatNumber(Math.round(now.load)) : formatNumber(Math.floor(g.world.cash))} title={live ? 'Compute your clients use now' : 'Cash in hand'} />
      </div>
      {vm.call ? <Call c={c} call={vm.call} /> : null}
      <div class="glance-grid">
        {glance.map((sec) => (
          <Section key={sec.id} caption={<><Icon id={sec.icon} /> {sec.head}</>} class="glance">
            {sec.rows.map((r) => (
              <div class="row" key={r.label} title={r.title}>
                <span class="muted">{r.label.replace(/:$/, '')}</span>
                <b class={`num ${r.tone ?? ''}`}>{r.value}</b>
              </div>
            ))}
            {sec.meter ? <Meter pct={sec.meter.pct} tone={sec.meter.tone} slim title={sec.meter.title} /> : null}
          </Section>
        ))}
      </div>
      <PaneCols
        left={
          <>
            {vm.course ? <Course c={c} course={vm.course} /> : null}
            {e.copy ? (
              <Section caption="Where you are">
                <div class="voice" style={{ margin: '0 0 6px' }}>{e.copy.line}</div>
                <div class="kv">
                  <div class="k">Where</div><div>{e.copy.place}</div>
                  <div class="k">The problem</div><div>{e.copy.problem}</div>
                  <div class="k">New verb</div><div>{e.copy.verb}</div>
                </div>
                {e.debug ? <div class="warn-text">Debug: everything unlocked</div> : null}
              </Section>
            ) : null}
            {vm.move ? <Move c={c} m={vm.move} /> : <Legacy c={c} />}
          </>
        }
        right={
          <>
            <Scripts c={c} s={vm.scripts} />
            <StepAway c={c} />
          </>
        }
      />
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
    <div class="prog-pane cols">
      <Section caption="Improvements">
        <div class="lead">Make what you already own better, level by level. They last for this company.</div>
        <div class="slots cols">{vm.upgrades.map((u) => <Upgrade key={u.id} c={c} u={u} />)}</div>
      </Section>
    </div>
  );
}

function BankBody({ c, b }: { c: KeyContext; b: BankVM }) {
  if (b.loan) {
    return (
      <Section caption={<><Icon id="bank" /> {b.who}</>}>
        <div class="row"><span>Still owed</span><b class="mono">{b.loan.owed}</b></div>
        <Meter pct={b.loan.paidPct} title={`${b.loan.paidPct}% repaid`} />
        <div class="lead">{b.loan.lead}</div>
        <div class="actions"><Btn c={c} b={b.loan.repay} /></div>
      </Section>
    );
  }
  return b.offer ? (
    <Section caption={<><Icon id="bank" /> {b.who}</>}>
      <div class="lead">{b.offer.lead}</div>
      <div class="actions"><Btn c={c} b={b.offer.take} /></div>
      <div class="lead muted">{b.offer.ladder}</div>
    </Section>
  ) : (
    <Section caption={<><Icon id="bank" /> {b.who}</>}><div class="muted">Nothing to borrow right now.</div></Section>
  );
}

/** Bank: borrowing and paying back. */
export function Bank({ c }: { c: KeyContext }) {
  c.store.rev.value;
  return <div class="prog-pane"><BankBody c={c} b={improveVM(c.store.game).bank} /></div>;
}

