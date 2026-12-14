// The Server Room's side (DESIGN §27.4, §30.2): in the context rail while the room is open. The selected item's
// property sheet, the item in hand, or, with nothing selected, the room at a glance and what needs a hand (UI5).
// The view-models decide everything; this draws them.
import type { KeyContext } from '../../input/keys';
import { BUILD_DEFS } from '../../text/labels';
import { formatMoney } from '../../text/format';
import { ENTITY_ICON } from '../../icons/maps';
import { blurbOf } from '../../vm/dock';
import { inspectorVM } from '../../vm/inspector';
import { nextRack, roomVM, type TroubleId } from '../../vm/room';
import { showTile } from '../../input/camera';
import { priceOf } from '../../../core/queries/prices';
import { derive } from '../../../core/index';
import { Icon, Meter, Section } from '../kit';
import { Properties } from './Properties';

/** The sentence for the screen in use: a mouse's, or a finger's on the phone layout. */
export const hint = (c: KeyContext, mouse: string, finger: string): string => (c.view.compact.value ? finger : mouse);

/** The side with a build item in hand: what it is, what it does and what it costs. */
function InHand({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const tool = c.view.tool.value;
  const g = c.store.game;
  if (tool.kind === 'cable') {
    return (
      <Section caption="In hand">
        <div class="sel-head"><Icon id="plug" big /><span class="grow"><b>Cable</b><span class="muted">{hint(c, 'Click a rack, shelf or switch, then the next one.', 'Tap a rack, shelf or switch, then the next one.')}</span></span></div>
        <div class="lead">Linked racks pool their compute into one cluster. Each hop past two costs a little of it.</div>
        <div class="lead muted">{hint(c, 'Esc or a right click puts it down.', 'The Cancel button in the toolbar puts it down.')}</div>
      </Section>
    );
  }
  if (tool.kind !== 'build') return null;
  const kind = tool.item;
  const def = BUILD_DEFS[kind];
  const price = priceOf(kind, derive(g).mods);
  return (
    <Section caption="In hand">
      <div class="sel-head"><Icon id={ENTITY_ICON[kind]} big /><span class="grow"><b>{def.label}</b><span class="muted">{blurbOf(g, kind)}</span></span></div>
      <div class="lead muted">{hint(c, 'Click a free floor tile to place it. Esc or a right click puts it down.', 'Tap a free floor tile to place it. The Cancel button in the toolbar puts it down.')}</div>
      <div class="row"><span class="muted">Each</span><b class={`num ${g.world.cash < price ? 'neg' : ''}`}>{formatMoney(price)}</b></div>
      <div class="row"><span class="muted">Cash</span><span class="num">{formatMoney(Math.floor(g.world.cash))}</span></div>
    </Section>
  );
}

/** Where each of the overview's lists stepped to last, so the next click shows the next one (M110). */
const stepped: Partial<Record<TroubleId, number>> = {};

/** Selects a holder from the overview, panning just far enough to show it. */
function pickRack(c: KeyContext, id: number): void {
  const w = c.store.game.world;
  const e = w.entities[id];
  if (!e) return;
  showTile(c.view.camera, e.x, e.y, w.room, c.view.viewport);
  c.view.selection.value = id;
}

/** The room at a glance while nothing is selected (M110): its clusters, then what needs a hand. */
function Overview({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const vm = roomVM(c.store.game);
  return (
    <>
      <Section caption="The room" class="room-glance">
        <div class="lead">{vm.lead}</div>
        {vm.clusters.length ? (
          <div class="room-rows">
            {vm.clusters.map((k) => (
              <button key={k.id} class="room-row" title={`Cluster #${k.id}: ${k.work}. ${hint(c, 'Click', 'Tap')} to select it.`} onClick={() => pickRack(c, k.rack)}>
                <span class="cluster-dot" style={{ background: k.color }} />
                <span class="work"><Icon id={k.icon} /> {k.work}</span>
                <span class="line">
                  <span class="muted">{k.kit}</span>
                  {k.status ? <span class={k.status.tone}>{k.status.text}</span> : null}
                </span>
                <Meter pct={k.load.pct} tone={k.load.tone} slim title={`${k.load.text} compute in use this hour`} />
                <span class="num">{k.load.text}</span>
              </button>
            ))}
          </div>
        ) : null}
      </Section>
      {vm.trouble.length ? (
        <Section caption="Needs a hand">
          {vm.trouble.map((t) => (
            <div class="row trouble-row" key={t.id}>
              <span><Icon id={t.icon} /> {t.text}</span>
              <button
                class="small"
                title={t.racks.length > 1 ? `Select them one at a time (${t.racks.length} racks)` : 'Select it'}
                onClick={() => {
                  const id = nextRack(t.racks, stepped[t.id]);
                  if (id === undefined) return;
                  stepped[t.id] = id;
                  pickRack(c, id);
                }}
              >
                {t.racks.length > 1 ? 'Next' : 'Show'}
              </button>
            </div>
          ))}
        </Section>
      ) : null}
      <div class="hint">{hint(c, 'Click a rack, shelf or machine in the room to see it here, or pick something to build from the toolbar.', 'Tap a rack, shelf or machine in the room to see it here, or pick something to build from the toolbar.')}</div>
    </>
  );
}

/** What the side shows now: the item in hand, the selection's property sheet, or the room at a glance. */
export function RoomSide({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = inspectorVM(c.store.game, c.view.selection.value, c.view.confirm.value);
  const tool = c.view.tool.value;
  return <div class="selected-col">{tool.kind !== 'idle' ? <InHand c={c} /> : vm ? <Properties c={c} vm={vm} /> : <Overview c={c} />}</div>;
}
