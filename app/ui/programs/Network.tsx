// The Network program (rebuild step 8.8, DESIGN §25.5; a property sheet since V21, DESIGN §27.4): your remote sites
// and where to open the next. A tab per job (Sites, Open a site); the globe and its projects join in M96. The
// view-model decides everything; this draws it.
import type { KeyContext } from '../../input/keys';
import type { NetworkTab } from '../../view/state';
import type { NetworkVM, OpenVM, SiteVM } from '../../vm/network';
import { Btn, Chip } from '../Btn';
import { Group, Icon, Progress, Tabs } from '../win/kit';

function Site({ c, s }: { c: KeyContext; s: SiteVM }) {
  return (
    <Group caption={<><Icon id={s.icon} /> {s.title}</>}>
      <div class="kv">
        <div class="k">Compute</div><div class="mono">{s.compute}</div>
        <div class="k">Modules</div><div class="mono">{s.modules}</div>
        <div class="k">Health</div><div class={`mono ${s.tone}`}>{s.health}%</div>
        <div class="k">Upkeep</div><div class="mono">{s.cost}</div>
      </div>
      <Progress pct={s.health} tone={s.barCls} title="Health: a worn site loses compute" />
      <div class="muted" style={{ marginTop: '4px' }}>Hosting</div>
      <div class="chips">{s.hosts.map((h) => <Chip key={h.label} c={c} b={h} />)}</div>
      <div class="actions"><Btn c={c} b={s.expand} /><Btn c={c} b={s.service} /></div>
    </Group>
  );
}

function Open({ c, o }: { c: KeyContext; o: OpenVM }) {
  return (
    <Group caption={<><Icon id={o.icon} /> {o.title}</>}>
      <div class="lead" style={{ marginTop: 0 }}>{o.blurb}</div>
      <div class="muted">{o.facts}</div>
      <div class="actions"><Btn c={c} b={o.open} /></div>
    </Group>
  );
}

export function Network({ c, vm }: { c: KeyContext; vm: NetworkVM }) {
  const tabs: { id: NetworkTab; label: string }[] = [
    { id: 'sites', label: `Sites (${vm.sites.length})` },
    { id: 'open', label: 'Open a site' },
  ];
  const want = c.view.networkTab.value;
  // Open on your sites once you have one, else on where to open the first.
  const tab: NetworkTab = want ?? (vm.sites.length ? 'sites' : 'open');
  return (
    <div class="prog-pane wide">
      <div class="lead">{vm.lead}</div>
      {vm.locked ? (
        <div class="empty-state"><Icon id="globe" big /><br />{vm.locked}</div>
      ) : (
        <Tabs tabs={tabs} active={tab} onPick={(t) => (c.view.networkTab.value = t)}>
          {tab === 'sites' ? (
            vm.sites.length ? <div class="grid2">{vm.sites.map((s) => <Site key={s.id} c={c} s={s} />)}</div> : <div class="empty-state">No sites yet. Open one on the next tab.</div>
          ) : vm.open.length ? (
            <div class="grid2">{vm.open.map((o) => <Open key={o.location} c={c} o={o} />)}</div>
          ) : (
            <div class="empty-state">Every location has a site.</div>
          )}
        </Tabs>
      )}
    </div>
  );
}
