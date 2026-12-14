// Properties (DESIGN §27.4, §27.8.1): the Server Room's Selected column for a selected rack, shelf or machine. A
// property sheet (General, Servers, Parts) and, under it, the Upgrade Impact box: point at a part or a server and it
// says what that would change before you pay (app/vm/impact.ts). The view-models decide everything; this draws them.
import type { KeyContext } from '../../input/keys';
import { PIP_COLORS } from '../../view/palette';
import type { BuyAmount, PropTab } from '../../view/state';
import type { ButtonVM } from '../../vm/buttons';
import type { ClusterCardVM } from '../../vm/cluster';
import { impactVM, type ImpactChoice } from '../../vm/impact';
import type { InspectorVM, MilestoneVM, SlotVM } from '../../vm/inspector';
import { Btn, Chip } from '../Btn';
import { ImpactRows } from '../parts';
import { arm, deselect, send, setProgram } from '../shell';
import { Section, Icon, Meter, Tabs } from '../kit';

/** Pointing at a choice previews it in the Impact box; leaving clears it. Keyboard focus does the same. */
function hover(c: KeyContext, choice: ImpactChoice | null): { onMouseEnter: () => void; onMouseLeave: () => void; onFocus: () => void; onBlur: () => void } {
  const set = (): void => void (c.view.impact.value = choice);
  const clear = (): void => void (c.view.impact.value = null);
  return { onMouseEnter: set, onMouseLeave: clear, onFocus: set, onBlur: clear };
}

/** The choice a server-add button would make, from the command it carries. */
const serverChoice = (b: ButtonVM): ImpactChoice | null => (b.cmd.t === 'server.add' ? { k: 'server', kind: b.cmd.kind } : null);

function Cluster({ c, vm }: { c: KeyContext; vm: ClusterCardVM }) {
  const cables = vm.cables.map((cb) => (
    <div class="row" key={cb.cut.cmd.t === 'cut' ? cb.cut.cmd.cable : cb.name}>
      <span class="muted"><Icon id="plug" /> {cb.name}</span>
      <Btn c={c} b={cb.cut} />
    </div>
  ));
  const k = vm.cluster;
  if (!k) {
    return (
      <Section caption="Network">
        <div class="lead">No rack linked yet. Pick Cable in the toolbar (<kbd>K</kbd>), click this switch, then a rack.</div>
        {cables}
      </Section>
    );
  }
  return (
    <Section caption={`Cluster #${k.id}`}>
      <div><span class="cluster-dot" style={{ background: k.color }} /><Icon id={k.workIcon} /> {k.work}</div>
      <div class="lead">
        {k.summary}
        {k.overhead ? <span class="warn-text"> {k.overhead}</span> : null}
      </div>
      {vm.hosting ? (
        <>
          {vm.hosting.clients.map((h) => (
            <div class="row" key={h.id}>
              <span>{h.client} <span class="muted">· needs {h.need}</span></span>
              <span class={h.status.tone}>{h.status.text}</span>
            </div>
          ))}
          <div class="muted">{vm.hosting.load}</div>
          {vm.hosting.hostHere.length ? <div class="chips">{vm.hosting.hostHere.map((b) => <Btn key={JSON.stringify(b.cmd)} c={c} b={b} />)}</div> : null}
        </>
      ) : null}
      {k.lone && vm.cables.length === 0 ? <div class="lead">Link racks with Cable (<kbd>K</kbd>) and they pool their compute into one cluster.</div> : null}
      {cables}
    </Section>
  );
}

function Slot({ c, s }: { c: KeyContext; s: SlotVM }) {
  return (
    <div class="slot">
      <span class="pip" style={{ background: PIP_COLORS[s.pip] }} />
      {s.name === null ? (
        <>
          <span class="grow muted">Empty</span>
          {s.add.map((b) => (
            <span key={b.label} {...hover(c, serverChoice(b))}>
              <Btn c={c} b={b} />
            </span>
          ))}
        </>
      ) : (
        <>
          <span class="grow">{s.name} <span class="muted">· {s.status}</span></span>
          {s.health ? (
            <span class={`wear-bar ${s.health.worn ? 'worn' : ''}`} title={s.health.title}>
              <i style={{ width: `${s.health.pct}%` }} />
            </span>
          ) : null}
          {s.repair ? <Btn c={c} b={s.repair} /> : null}
          {s.sell ? <Btn c={c} b={s.sell} /> : null}
        </>
      )}
    </div>
  );
}

const AMOUNTS: readonly { id: BuyAmount; label: string; title: string }[] = [
  { id: 1, label: '×1', title: 'The buttons below buy one server' },
  { id: 10, label: '×10', title: 'The buttons below buy up to ten servers' },
  { id: 'max', label: 'Max', title: 'The buttons below buy as many servers as the slots and your cash allow' },
];

/** The server picker's ×1 / ×10 / Max (M121): how many each Fill button buys. A view choice, not the game's. */
function BuyAmounts({ c }: { c: KeyContext }) {
  const now = c.view.buyAmount.value;
  return (
    <div class="seg" role="radiogroup" aria-label="How many to buy" data-tut="buy-amount">
      {AMOUNTS.map((a) => (
        <button key={a.label} class={`small ${now === a.id ? 'active' : ''}`} role="radio" aria-checked={now === a.id} title={a.title} onClick={() => (c.view.buyAmount.value = a.id)}>
          {a.label}
        </button>
      ))}
    </div>
  );
}

/** Each kind's count toward its next milestone (DESIGN §31.3). */
function Milestones({ list }: { list: readonly MilestoneVM[] }) {
  if (!list.length) return null;
  return (
    <div class="milestones">
      {list.map((m) => (
        <div class="milestone" key={m.kind} title={m.title}>
          <span class="muted">{m.label}</span>
          <b>{m.mult}</b>
          <Meter pct={m.pct} tone="gold" slim title={m.title} />
        </div>
      ))}
    </div>
  );
}

function Impact({ c, rackId }: { c: KeyContext; rackId: number }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const choice = c.view.impact.value;
  const vm = choice ? impactVM(c.store.game, rackId, choice) : null;
  return (
    <Section caption="Upgrade Impact" class="impact">
      {vm ? (
        <>
          <div class="muted">{vm.role}</div>
          <ImpactRows lines={vm.lines} />
          <div class="row">
            <span>Class:</span>
            <span class={vm.cls.dir === 'up' ? 'pos' : vm.cls.dir === 'down' ? 'neg' : ''}>{vm.cls.dir === 'up' ? '▲ ' : vm.cls.dir === 'down' ? '▼ ' : ''}{vm.cls.name} [{vm.cls.tier}]</span>
          </div>
        </>
      ) : (
        <div class="muted">Point at a part or a server to see what it changes.</div>
      )}
    </Section>
  );
}

function Sell({ c, vm }: { c: KeyContext; vm: InspectorVM }) {
  const s = vm.sell;
  const sell = (): void => {
    if (send(c, s.cmd)) deselect(c.view);
  };
  if (s.twoStep && s.armed) {
    return (
      <Section caption="Sell">
        <div class="warn-text">Sell this and all its servers for +{s.value}?</div>
        <div class="actions">
          <button class="danger" onClick={sell}>Sell it</button>
          <button onClick={() => (c.view.confirm.value = null)}>Keep it</button>
        </div>
      </Section>
    );
  }
  return (
    <div class="actions">
      <button class="small danger" onClick={() => (s.twoStep ? arm(c.view, s.key) : sell())}>Sell for +{s.value}</button>
    </div>
  );
}

export function Properties({ c, vm }: { c: KeyContext; vm: InspectorVM }) {
  const tabs: { id: PropTab; label: string }[] = [{ id: 'general', label: 'General' }];
  if (vm.servers) tabs.push({ id: 'servers', label: 'Servers' });
  if (vm.parts) tabs.push({ id: 'parts', label: 'Parts' });
  const want = c.view.propTab.value;
  const tab = tabs.some((t) => t.id === want) ? want : 'general';
  const holds = vm.servers !== null;
  return (
    <>
      <Section caption="Selected">
        <div class="inspector-head">
          <Icon id={vm.icon} big />
          <span class="grow">
            <span class="title">{vm.title}</span>
            <div class="lead" style={{ margin: 0 }}>{vm.lead}</div>
          </span>
          <button class="icon ghost" title="Close (Esc)" aria-label="Close" onClick={() => deselect(c.view)}><Icon id="cross" /></button>
        </div>
      </Section>
      <Tabs tabs={tabs} active={tab} onPick={(t) => (c.view.propTab.value = t)} class="props">
        {tab === 'general' ? (
          <>
            <div class={`stat-grid ${vm.tiles.length === 3 ? 'three' : ''}`} style={{ marginTop: 0 }}>
              {vm.tiles.map((t) => (
                <div class="stat-tile" key={t.label}>
                  <small>{t.label}</small>
                  <b class={t.cls}>{t.value}</b>
                </div>
              ))}
            </div>
            {vm.cluster ? <div style={{ marginTop: '8px' }}><Cluster c={c} vm={vm.cluster} /></div> : null}
          </>
        ) : tab === 'servers' && vm.servers ? (
          <>
            {vm.servers.service ? (
              <div class="row" style={{ justifyContent: 'flex-end' }}>
                <button class="small" title="Open Tune-up on this rack: sweep it for a bigger bonus" onClick={() => { c.view.tuneHolder.value = vm.id; setProgram(c.view, 'tuneup'); }}>Tune-up…</button>
                <Btn c={c} b={vm.servers.service} />
              </div>
            ) : null}
            {vm.servers.slots.map((s) => <Slot key={s.index} c={c} s={s} />)}
            <div class="buy-head">
              <span class="muted">Buy</span>
              <BuyAmounts c={c} />
            </div>
            {vm.servers.controls.length ? <div class="actions">{vm.servers.controls.map((b) => <Btn key={b.label} c={c} b={b} />)}</div> : null}
            <Milestones list={vm.servers.milestones} />
          </>
        ) : vm.parts ? (
          <>
            <div class="num muted">{vm.parts.summary}</div>
            {vm.parts.rows.map((r) => (
              <div class="part-row" key={r.label}>
                <span class="muted">{r.label}</span>
                <div class="part-buttons">
                  {r.chips.map((ch) => (
                    <span key={ch.label} {...hover(c, { k: 'part', slot: r.slot, id: ch.part })}>
                      <Chip c={c} b={ch} />
                    </span>
                  ))}
                </div>
              </div>
            ))}
            <div class="lead">Every server in this rack gets these parts. Refitting reboots them.</div>
          </>
        ) : null}
      </Tabs>
      {holds ? <Impact c={c} rackId={vm.id} /> : null}
      <Sell c={c} vm={vm} />
    </>
  );
}
