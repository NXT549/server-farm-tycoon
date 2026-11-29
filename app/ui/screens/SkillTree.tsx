// The Founder Skill Tree screen (rebuild step 8.9, DESIGN §17.2, §19.1): spend ◆ on skills, pick where the next
// company goes, found it. The view-model (app/vm/tree.ts) decides everything; this draws it.
import type { LocationId, PerkId } from '../../../content/index';
import type { KeyContext } from '../../input/keys';
import { TREE_H, TREE_W, type TreeVM } from '../../vm/tree';
import { iconUrl } from '../../icons/index';
import { foundCompany, send } from '../shell';
import { Icon, tip } from '../win/kit';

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
        <svg class="tree" viewBox={`0 0 ${TREE_W} ${TREE_H}`} preserveAspectRatio="xMidYMid meet">
          {vm.links.map((l) => <path key={l.id} class={`link b-${l.branch} ${l.lit ? 'lit' : ''}`} pathLength={1} d={l.d} />)}
          {vm.heads.map((h) => <text key={h.branch} class={`branch-label b-${h.branch}`} x={h.x} y={h.y}>{h.label}</text>)}
          <g class="node root" transform={`translate(${vm.root.x},${vm.root.y})`}>
            <circle class="ring" r={26} />
            <circle class="core" r={22} />
            <text class="icon" y={7}>◆</text>
          </g>
          {vm.nodes.map((n) => (
            <g key={n.id} class={`node ${n.state} b-${n.branch} ${n.selected ? 'selected' : ''}`} transform={`translate(${n.x},${n.y})`} onClick={() => select(n.id)}>
              <g class="node-body">
                <title>{n.title}</title>
                <circle class="halo" r={31} />
                <circle class="ring" r={26} />
                <circle class="core" r={22} />
                <image href={iconUrl(n.icon, 32)} x={-16} y={-16} width={32} height={32} />
                <text class="lvl" y={42}>{n.level}</text>
              </g>
            </g>
          ))}
        </svg>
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
