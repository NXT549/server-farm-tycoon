// The Network tab (rebuild step 8.8, DESIGN §25.5): your remote sites and where to open the next. The view-model
// decides everything; this draws it. The Network map itself is drawn on the stage in Phase 9.3.
import type { KeyContext } from '../input/keys';
import type { NetworkVM, OpenVM, SiteVM } from '../vm/network';
import { Btn, Chip } from './Btn';

const SMALL = { fontSize: '11.5px' } as const;

function SiteCard({ c, s }: { c: KeyContext; s: SiteVM }) {
  return (
    <div class="card">
      <div class="row"><span class="title">{s.title}</span><span class="mono muted">{s.cost}</span></div>
      <div class="stat-grid three">
        <div class="stat-tile"><small>Compute</small><b>{s.compute}</b></div>
        <div class="stat-tile"><small>Modules</small><b>{s.modules}</b></div>
        <div class="stat-tile"><small>Health</small><b class={s.tone}>{s.health}%</b></div>
      </div>
      <div class={`bar ${s.barCls}`}><div style={{ width: `${s.health}%` }} /></div>
      <div class="muted" style={SMALL}>Hosting</div>
      <div class="chips">{s.hosts.map((h) => <Chip key={h.label} c={c} b={h} />)}</div>
      <div class="actions"><Btn c={c} b={s.expand} /><Btn c={c} b={s.service} /></div>
    </div>
  );
}

function Open({ c, o }: { c: KeyContext; o: OpenVM }) {
  return (
    <div class="card quiet">
      <div class="row"><span class="title">{o.title}</span></div>
      <div class="lead">{o.blurb}</div>
      <div class="muted" style={SMALL}>{o.facts}</div>
      <div class="actions"><Btn c={c} b={o.open} big /></div>
    </div>
  );
}

export function Network({ c, vm }: { c: KeyContext; vm: NetworkVM }) {
  return (
    <>
      <div class="lead">{vm.lead}</div>
      {vm.locked ? <div class="card quiet empty-state">{vm.locked}</div> : null}
      {vm.sites.length ? <h4>Your sites</h4> : null}
      {vm.sites.map((s) => <SiteCard key={s.id} c={c} s={s} />)}
      {vm.open.length ? <h4>Open a site</h4> : null}
      {vm.open.map((o) => <Open key={o.location} c={c} o={o} />)}
    </>
  );
}
