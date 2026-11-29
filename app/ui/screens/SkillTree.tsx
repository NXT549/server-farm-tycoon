// The Founder Skill Tree screen (rebuild step 8.9, DESIGN §17.2, §19.1): spend ◆ on skills, pick where the next
// company goes, found it. The view-model (app/vm/tree.ts) decides everything; this draws it.
import type { LocationId, PerkId } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { Fragment } from 'preact';
import { NODE, TREE_H, TREE_W, type TreeVM } from '../../vm/tree';
import { iconUrl } from '../../icons/index';
import { foundCompany, send } from '../shell';
import { Icon, tip } from '../win/kit';

/** A button's place: its centre at (x, y), in the tree's own pixels. */
const at = (x: number, y: number): { left: string; top: string } => ({ left: `${x - NODE / 2}px`, top: `${y - NODE / 2}px` });

export function SkillTree({ c, vm }: { c: KeyContext; vm: TreeVM }) {
  const select = (id: PerkId): void => void (c.view.selectedPerk.value = id);
  const pickLocation = (id: LocationId): void => void (c.view.foundLocation.value = id);
  const card = vm.card;
  return (
    <div class="panel-screen tree-screen">
      {vm.head.k === 'bankrupt' ? (
        <>
          <h1 class="neg">Founder Skill Tree</h1>
          <p class="muted center-text">Bankruptcy earns no Founder Points, but your skills and unspent ◆ are safe.</p>
        </>
      ) : (
        <>
          <h1 class="meta-text">Company sold</h1>
          <p class="muted center-text">You sold it for <b class="meta-text">◆ {vm.head.earned}</b> after {vm.head.lifetime} in earnings.</p>
        </>
      )}
      <div class="tree-top">
        <span class="muted">Skills last for every company you found. Unspent ◆ carry over.</span>
        <span class="big-points">◆ {vm.points}</span>
      </div>
      <div class="tree-wrap">
        <div class="tree-field">
          <div class="tree-canvas" style={{ width: `${TREE_W}px`, height: `${TREE_H}px` }}>
            <svg class="tree-links" width={TREE_W} height={TREE_H} viewBox={`0 0 ${TREE_W} ${TREE_H}`} shape-rendering="crispEdges" aria-hidden="true">
              {vm.links.map((l) => <path key={l.id} class={`link b-${l.branch} ${l.lit ? 'lit' : ''}`} d={l.d} />)}
            </svg>
            {vm.heads.map((h) => <span key={h.branch} class={`branch-label b-${h.branch}`} style={{ left: `${h.x}px`, top: `${h.y}px` }}>{h.label}</span>)}
            <span class="tree-node root" style={at(vm.root.x, vm.root.y)} title="Founder Points (◆)"><img class="px" src={iconUrl('gem', 32)} width={32} height={32} alt="" draggable={false} /></span>
            {vm.nodes.map((n) => (
              <Fragment key={n.id}>
                <button class={`tree-node ${n.state} b-${n.branch} ${n.bought ? 'bought' : ''} ${n.selected ? 'selected' : ''}`} style={at(n.x, n.y)} title={tip(n.title)} aria-pressed={n.bought} onClick={() => select(n.id)}>
                  <img class="px" src={iconUrl(n.icon, 32)} width={32} height={32} alt="" draggable={false} />
                  {n.state === 'maxed' ? <img class="badge px" src={iconUrl('check', 16)} width={16} height={16} alt="" draggable={false} /> : null}
                </button>
                <span class={`tree-lvl ${n.state} ${n.selected ? 'selected' : ''}`} style={{ left: `${n.x}px`, top: `${n.y + NODE / 2 + 3}px` }}>{n.level}</span>
              </Fragment>
            ))}
          </div>
        </div>
        <div class={`node-card b-${card.branch}`}>
          <div class="muted">{card.branchLabel}</div>
          <div class="node-title"><Icon id={card.icon} /> {card.title}</div>
          <div class="mono meta-text">{card.pips}</div>
          <div class="kv">
            <div class="k">Now</div><div>{card.now}</div>
            {card.next !== null ? <><div class="k">Next</div><div>{card.next}</div></> : null}
          </div>
          {card.need ? <div class="warn-text">{card.need}</div> : null}
          {card.buy ? (
            <button class={`primary ${card.buy.off ? 'disabled' : ''}`} title={tip(card.buy.title)} onClick={() => send(c, { t: 'perk.buy', id: card.id })}>{card.buy.label}</button>
          ) : (
            <div class="pos">Maxed</div>
          )}
        </div>
      </div>
      <div class="location-picker">
        <div class="title">Where to?</div>
        <div class="location-cards">
          {vm.locations.map((l) => (
            <button key={l.id} class={`location-card ${l.picked ? 'active' : ''}`} title={tip(l.blurb)} onClick={() => pickLocation(l.id)}>
              <div class="loc-name"><Icon id={l.icon} /> {l.name}{l.visited ? <span class="muted"> · been here</span> : null}</div>
              <div class="loc-effects mono">{l.effects}</div>
              <div class="loc-blurb muted">{l.blurb}</div>
            </button>
          ))}
        </div>
      </div>
      <button class="primary" onClick={() => foundCompany(c)}>{vm.found}</button>
    </div>
  );
}
