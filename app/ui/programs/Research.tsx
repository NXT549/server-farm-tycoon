// The Research program (M94, DESIGN §27.8.2, §27.4): the all-nighter, the team (you and your staff, each on a
// queue), the three queues as tabs with their lists, the finance studies, what you have learned, and the Hire
// dialog with the board of candidates. The view-model (app/vm/research.ts) decides everything; this draws it.
import { BALANCE, type QueueId } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { progressVM } from '../../vm/company';
import { researchVM, type ItemVM, type PersonVM, type QueuedVM, type ResearchVM } from '../../vm/research';
import { Btn, Chip } from '../Btn';
import { PaneCols } from '../parts';
import { arm, send } from '../shell';
import { Section, Icon, Meter, Tabs, Panel } from '../kit';

/** Skill as rating stars, out of the most a candidate can have. */
const pips = (skill: number): string => `${'★'.repeat(skill)}${'☆'.repeat(Math.max(0, BALANCE.research.skillMax - skill))}`;

function PersonRow({ c, p }: { c: KeyContext; p: PersonVM }) {
  const armed = p.fire !== null && c.view.confirm.value === p.fire.confirm;
  return (
    <tr>
      <td>{p.name}</td>
      <td title={`Skill ${p.skill}: ${p.skill} research-hour${p.skill === 1 ? '' : 's'} an hour`}>{pips(p.skill)}</td>
      <td class="num">{p.pay}</td>
      <td>{p.move.map((m) => <Chip key={m.label} c={c} b={m} />)}</td>
      <td title={p.working}>{p.working}</td>
      <td class="num">
        {p.fire === null ? null : armed ? (
          <>
            <button class="small danger" onClick={() => { arm(c.view, null); if (p.fire) send(c, p.fire.b.cmd); }}>Sure?</button>{' '}
            <button class="small" onClick={() => arm(c.view, null)}>Keep</button>
          </>
        ) : (
          <button class="small" title={p.fire.b.title} onClick={() => p.fire && arm(c.view, p.fire.confirm)}>Let go…</button>
        )}
      </td>
    </tr>
  );
}

function Item({ i, children }: { i: ItemVM; children?: preact.ComponentChildren }) {
  return (
    <div class="goal">
      <div class="row">
        <span><b>{i.label}</b>{i.later ? <> <span class="chip">{i.later}</span></> : null}</span>
        <span class="num muted">{Math.floor(i.pct)}%</span>
      </div>
      <div class="lead" style={{ margin: '1px 0 0' }}>{i.detail}</div>
      <Meter pct={i.pct} />
      {children ? <div class="actions">{children}</div> : null}
    </div>
  );
}

function Queue({ c, vm }: { c: KeyContext; vm: ResearchVM }) {
  const q = vm.queue;
  return (
    <div>
      <div class="lead">{q.blurb}. {q.people ? `${q.people} on it.` : 'Nobody on it.'}</div>
      <div class="row"><span>Working on now</span><b>{q.now}</b></div>
      {q.items.map((i: QueuedVM) => (
        <Item key={i.id} i={i}>
          {i.up ? <Btn c={c} b={i.up} /> : null}
          {i.down ? <Btn c={c} b={i.down} /> : null}
          <Btn c={c} b={i.remove} />
        </Item>
      ))}
      {q.idle ? <div class="lead">{q.idle}</div> : null}
      {q.add.length ? (
        <Section caption="Add to the list">
          {q.add.map((i) => (
            <Item key={i.id} i={i}><Btn c={c} b={i.b} /></Item>
          ))}
        </Section>
      ) : null}
    </div>
  );
}

function HireDialog({ c, vm }: { c: KeyContext; vm: ResearchVM }) {
  const close = (): void => { c.view.hireOpen.value = false; };
  return (
    <div class="inner-dialog" role="dialog" aria-label="Hire a researcher">
      <Panel title="Hire a researcher" icon="people" onClose={close}>
        <div class="lead">{vm.hire.cap}. {vm.hire.refresh}. A signing fee of half a day's pay, then the salary every hour.</div>
        {vm.hire.candidates.length ? (
          <div class="listview">
            <table>
              <thead><tr><th>Name</th><th>Skill</th><th class="num">Salary</th><th class="num">To sign</th><th /></tr></thead>
              <tbody>
                {vm.hire.candidates.map((k) => (
                  <tr key={k.id}>
                    <td>{k.name}</td>
                    <td title={`Skill ${k.skill}`}>{pips(k.skill)}</td>
                    <td class="num">{k.pay}</td>
                    <td class="num">{k.fee}</td>
                    <td class="num"><Btn c={c} b={k.hire} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div class="muted">Nobody on the board right now. {vm.hire.refresh}.</div>
        )}
        <div class="actions" style={{ justifyContent: 'flex-end' }}><button onClick={close}>Close</button></div>
      </Panel>
    </div>
  );
}

/** Research: who studies what, the board, the queues, the all-nighter, the finance studies and what is learned. */
export function Research({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const tab = c.view.researchTab.value;
  const vm = researchVM(g, { tab });
  const learned = progressVM(g).learned;
  return (
    <div class="prog-pane research cols">
      <PaneCols
        left={
          <>
      <Section caption={<><Icon id="flask" /> The lab</>}>
        <div class="row"><span>{vm.summary}</span></div>
        <div class="row"><span class={vm.boost.on ? 'pos' : 'muted'}>{vm.boost.status}</span><Btn c={c} b={vm.boost.b} /></div>
      </Section>
      <Section caption={<><Icon id="people" /> The team</>}>
        <div class="listview team-list">
          <table>
            <thead><tr><th>Name</th><th>Skill</th><th class="num">Pay</th><th>Queue</th><th>Working on</th><th /></tr></thead>
            <tbody>{vm.people.map((p) => <PersonRow key={String(p.key)} c={c} p={p} />)}</tbody>
          </table>
        </div>
        <div class="row">
          <span class="muted">{vm.hire.locked ?? `${vm.hire.cap} · ${vm.hire.refresh}`}</span>
          <button class={vm.hire.locked ? 'disabled' : ''} title={vm.hire.locked ?? 'See who is on the board'} onClick={() => { if (!vm.hire.locked) c.view.hireOpen.value = true; }}>Hire…</button>
        </div>
      </Section>
          </>
        }
        right={
          <>
      <Tabs tabs={vm.tabs.map((t) => ({ id: t.id, label: t.people ? `${t.label} (${t.people})` : t.label }))} active={tab} onPick={(id: QueueId) => { c.view.researchTab.value = id; }}>
        <Queue c={c} vm={vm} />
      </Tabs>
      <Section caption="Finance studies">
        {vm.finance.map((f) => (
          <div class="row" key={f.id}>
            <span><b>{f.label}</b> <span class="muted">{f.effect}</span></span>
            {f.done ? <span class="pos">Learned</span> : <span class="num muted">{Math.floor(f.pct)}%</span>}
          </div>
        ))}
      </Section>
      <Section caption="Learned">
        <div class="chips">{learned.map((t) => <span key={t.label} class="chip" title={t.lesson}>{t.label}</span>)}</div>
      </Section>
          </>
        }
      />
      {c.view.hireOpen.value && !vm.hire.locked ? <HireDialog c={c} vm={vm} /> : null}
    </div>
  );
}
