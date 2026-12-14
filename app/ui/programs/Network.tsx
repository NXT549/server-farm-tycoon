// The Network program (rebuild step 8.8, DESIGN §25.5; a property sheet since V21, DESIGN §27.4): the world map
// (V23 M113, decision UI8), your remote sites, where to open the next, and the projects (M96, DESIGN §27.8.4). A tab
// per job. The view-model decides everything; this draws it.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import type { NetworkTab } from '../../view/state';
import type { NetworkVM, OpenVM, ProjectVM, SiteVM } from '../../vm/network';
import { Btn } from '../Btn';
import { Section, Icon, Meter, Tabs } from '../kit';
import { WorldMap } from './WorldMap';

/** A card the map can point at: it scrolls into view and is marked until the map points elsewhere. */
function Card({ c, k, children }: { c: KeyContext; k: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  const focused = c.view.networkFocus.value === k;
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [focused]);
  return <div ref={ref} class={`net-card ${focused ? 'focus' : ''}`} data-card={k}>{children}</div>;
}

function Site({ c, s }: { c: KeyContext; s: SiteVM }) {
  return (
    <Card c={c} k={`site:${s.id}`}>
      <Section caption={<><Icon id={s.icon} /> {s.title}</>}>
        <div class="kv">
          <div class="k">Compute</div><div class="mono">{s.compute}</div>
          <div class="k">Modules</div><div class="mono">{s.modules}</div>
          <div class="k">Health</div><div class={`mono ${s.tone}`}>{s.health}%</div>
          <div class="k">Upkeep</div><div class="mono">{s.cost}</div>
        </div>
        <Meter pct={s.health} tone={s.barCls} title="Health: a worn site loses compute" />
        <div class="muted" style={{ marginTop: '4px' }}>Hosting</div>
        {s.clients.length ? (
          s.clients.map((h) => (
            <div class="row" key={h.id}>
              <span>{h.client}</span>
              <span class={h.status.tone}>{h.status.text}</span>
            </div>
          ))
        ) : (
          <div class="muted">Nobody yet: move clients here in Clients.</div>
        )}
        {s.hostHere.length ? <div class="chips">{s.hostHere.map((b) => <Btn key={JSON.stringify(b.cmd)} c={c} b={b} />)}</div> : null}
        <div class="actions"><Btn c={c} b={s.expand} /><Btn c={c} b={s.service} /></div>
      </Section>
    </Card>
  );
}

function Project({ c, p }: { c: KeyContext; p: ProjectVM }) {
  return (
    <Section caption={<><Icon id={p.state === 'built' ? 'check' : p.state === 'building' ? 'crane' : 'globe'} /> {p.label}</>} class={p.state === 'locked' ? 'dim' : ''}>
      <div class="lead" style={{ marginTop: 0 }}>{p.blurb}</div>
      <div class="muted">{p.facts}</div>
      <div><b>{p.effect}</b></div>
      <div class="listview" style={{ margin: '4px 0' }}>
        <table>
          <thead><tr><th /><th class="num">Without</th><th class="num">With</th></tr></thead>
          <tbody>{p.table.map((r) => <tr key={r.label}><td>{r.label}</td><td class="num">{r.without}</td><td class="num">{r.with}</td></tr>)}</tbody>
        </table>
      </div>
      {p.state === 'building' ? <><Meter pct={p.pct} title={`${p.pct}% built`} /><div class="muted">{p.left}</div></> : null}
      {p.state === 'built' ? <div class="pos"><Icon id="check" /> Built</div> : null}
      {p.build ? <div class="actions"><Btn c={c} b={p.build} /></div> : null}
    </Section>
  );
}

function Open({ c, o }: { c: KeyContext; o: OpenVM }) {
  return (
    <Card c={c} k={`loc:${o.location}`}>
      <Section caption={<><Icon id={o.icon} /> {o.title}</>}>
        <div class="lead" style={{ marginTop: 0 }}>{o.blurb}</div>
        <div class="muted">{o.facts}</div>
        <div class="actions"><Btn c={c} b={o.open} /></div>
      </Section>
    </Card>
  );
}

export function Network({ c, vm }: { c: KeyContext; vm: NetworkVM }) {
  const tabs: { id: NetworkTab; label: string; icon?: 'map' }[] = [
    { id: 'map', label: 'Map', icon: 'map' },
    { id: 'sites', label: `Sites (${vm.sites.length})` },
    { id: 'open', label: 'Open a site' },
    { id: 'projects', label: `Projects (${vm.projects.filter((x) => x.state === 'built').length}/${vm.projects.length})` },
  ];
  // The map first: where everything is, and a click from it to any card.
  const tab: NetworkTab = c.view.networkTab.value ?? 'map';
  const pick = (t: NetworkTab): void => {
    c.view.networkFocus.value = null;
    c.view.networkTab.value = t;
  };
  return (
    <div class="prog-pane wide">
      <div class="lead">{vm.lead}</div>
      {vm.locked ? (
        <div class="empty-state"><Icon id="globe" big /><br />{vm.locked}</div>
      ) : (
        <Tabs tabs={tabs} active={tab} onPick={pick}>
          {tab === 'map' ? (
            <WorldMap c={c} vm={vm.map} />
          ) : tab === 'projects' ? (
            <>
              <div class="lead">One project at a time, each once per company. Most make your remote sites' reach go further (bigger offers, a bigger MMO), and the last is the legacy that outlives the company.</div>
              <div class="grid2">{vm.projects.map((p) => <Project key={p.id} c={c} p={p} />)}</div>
            </>
          ) : tab === 'sites' ? (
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
