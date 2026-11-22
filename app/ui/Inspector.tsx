// The inspector (rebuild step 8.4): what is selected in the room, in the side panel. Header with stat tiles, the
// cluster card, the rack's servers and parts, and the sell button. The view-model decides everything; this draws it.
import type { KeyContext } from '../input/keys';
import { PIP_COLORS } from '../view/palette';
import type { InspectorVM, SlotVM } from '../vm/inspector';
import type { ClusterCardVM } from '../vm/cluster';
import { Btn, Chip } from './Btn';
import { arm, deselect, send } from './shell';

function Cluster({ c, vm }: { c: KeyContext; vm: ClusterCardVM }) {
  const cables = vm.cables.map((cb) => (
    <div class="row" key={cb.cut.cmd.t === 'cut' ? cb.cut.cmd.cable : cb.name}>
      <span class="muted">🔌 {cb.name}</span>
      <Btn c={c} b={cb.cut} />
    </div>
  ));
  const k = vm.cluster;
  if (!k) {
    return (
      <div class="card">
        <div class="title">Network</div>
        <div class="lead">No rack linked yet. Pick 🔌 Cable in the dock (<kbd>K</kbd>), click this switch, then a rack.</div>
        {cables}
      </div>
    );
  }
  return (
    <div class="card">
      <div class="row">
        <span class="title">
          <span class="cluster-dot" style={{ background: k.color }} />
          Cluster #{k.id}: {k.work}
        </span>
      </div>
      <div class="lead">
        {k.summary}
        {k.overhead ? <span class="warn-text"> {k.overhead}</span> : null}
      </div>
      {vm.roles ? (
        <>
          <div class="muted" style={{ fontSize: '11.5px', marginTop: '6px' }}>What should it work on?</div>
          <div class="chips">{vm.roles.map((r) => <Chip key={JSON.stringify(r.cmd)} c={c} b={r} />)}</div>
        </>
      ) : null}
      {k.lone && vm.cables.length === 0 ? <div class="lead">Link racks with 🔌 Cable (<kbd>K</kbd>) and they pool their compute into one cluster.</div> : null}
      {cables}
    </div>
  );
}

function Slot({ c, s }: { c: KeyContext; s: SlotVM }) {
  return (
    <div class="slot">
      <span class="pip" style={{ background: PIP_COLORS[s.pip] }} />
      {s.name === null ? (
        <>
          <span class="grow muted">Empty</span>
          {s.add.map((b) => <Btn key={b.label} c={c} b={b} />)}
        </>
      ) : (
        <>
          <span class="grow">
            {s.name} <span class="muted">· {s.status}</span>
          </span>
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

function Sell({ c, vm }: { c: KeyContext; vm: InspectorVM }) {
  const s = vm.sell;
  const sell = (): void => {
    if (send(c, s.cmd)) deselect(c.view);
  };
  if (s.twoStep && s.armed) {
    return (
      <div class="card">
        <div class="warn-text">Sell this rack and all its servers for +{s.value}?</div>
        <div class="actions">
          <button class="danger" onClick={sell}>Sell it</button>
          <button onClick={() => (c.view.confirm.value = null)}>Keep it</button>
        </div>
      </div>
    );
  }
  return (
    <div class="actions">
      <button class="ghost danger" onClick={() => (s.twoStep ? arm(c.view, s.key) : sell())}>Sell for +{s.value}</button>
    </div>
  );
}

export function Inspector({ c, vm }: { c: KeyContext; vm: InspectorVM }) {
  return (
    <>
      <div class="card hero">
        <div class="inspector-head">
          <span class="thumb">{vm.glyph}</span>
          <span class="grow">
            <span class="title">{vm.title}</span>
            <div class="lead" style={{ margin: 0 }}>{vm.lead}</div>
          </span>
          <button class="icon" title="Close (Esc)" onClick={() => deselect(c.view)}>✕</button>
        </div>
        <div class={`stat-grid ${vm.tiles.length === 3 ? 'three' : ''}`}>
          {vm.tiles.map((t) => (
            <div class="stat-tile" key={t.label}>
              <small>{t.label}</small>
              <b class={t.cls}>{t.value}</b>
            </div>
          ))}
        </div>
      </div>
      {vm.cluster ? <Cluster c={c} vm={vm.cluster} /> : null}
      {vm.servers ? (
        <>
          <div class="card">
            <div class="row">
              <span class="title">Servers</span>
              {vm.servers.service ? <Btn c={c} b={vm.servers.service} /> : null}
            </div>
            {vm.servers.slots.map((s) => <Slot key={s.index} c={c} s={s} />)}
          </div>
          {vm.servers.controls.length ? <div class="actions">{vm.servers.controls.map((b) => <Btn key={b.label} c={c} b={b} />)}</div> : null}
        </>
      ) : null}
      {vm.parts ? (
        <details class="card">
          <summary>
            <span class="title" style={{ color: 'var(--text)' }}>Parts</span> <span class="mono muted">{vm.parts.summary}</span>
          </summary>
          {vm.parts.rows.map((r) => (
            <div class="part-row" key={r.label}>
              <span class="muted">{r.label}</span>
              <div class="part-buttons">{r.chips.map((ch) => <Chip key={ch.label} c={c} b={ch} />)}</div>
            </div>
          ))}
          <div class="lead">Every server in this rack gets these parts. Refitting reboots them.</div>
        </details>
      ) : null}
      <Sell c={c} vm={vm} />
    </>
  );
}
