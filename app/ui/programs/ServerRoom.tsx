// The Server Room program (DESIGN §27.4): the build dock as a toolbar, the room's canvas (app/canvas, drawn in
// pixels since rebuild step 9.1), the Selected column (the item's property sheet, or the item in hand) and a status
// bar. The view-models decide everything; this draws them.
import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { BUILD_DEFS } from '../../text/labels';
import { formatMoney } from '../../text/format';
import { ENTITY_ICON } from '../../icons/maps';
import { blurbOf, dockVM } from '../../vm/dock';
import { inspectorVM } from '../../vm/inspector';
import { nextRack, roomVM, type TroubleId } from '../../vm/room';
import { fitRoom, fitStep, resetCamera, showTile } from '../../input/camera';
import { bankruptBanner } from '../../vm/screens';
import { priceOf } from '../../../core/queries/prices';
import { derive, entityAt } from '../../../core/index';
import { cancel } from '../../input/tools';
import { pick, pickCableTool, runHud, send } from '../shell';
import { addFrameHook, Stage } from '../Stage';
import { Group, Icon, Progress } from '../win/kit';
import { Properties } from './Properties';

function Toolbar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = dockVM(c.store.game);
  if (!vm) return <div class="toolbar" />;
  const tool = c.view.tool.value;
  const overlay = c.view.overlay.value;
  const idea = vm.idea;
  return (
    <div class="toolbar" role="toolbar" aria-label="Build">
      {vm.groups.map((grp, gi) => (
        <Fragment key={grp.label}>
          {gi > 0 ? <span class="tsep" /> : null}
          {grp.tools.map((t) => (
            <button key={t.kind} data-tut={`build-${t.kind}`} class={`flat tool ${tool.kind === 'build' && tool.item === t.kind ? 'active' : ''} ${t.poor ? 'poor' : ''}`} title={t.title} onClick={() => pick(c, t.kind)}>
              <Icon id={t.icon} big />
              <span class="name">{t.name}</span>
              <span class="price">{t.price}</span>
            </button>
          ))}
          {grp.cable ? (
            <button key="cable" class={`flat tool ${tool.kind === 'cable' ? 'active' : ''}`} title={grp.cable.title} onClick={() => pickCableTool(c)}>
              <Icon id="plug" big />
              <span class="name">Cable</span>
              <span class="price">{grp.cable.price}</span>
            </button>
          ) : null}
        </Fragment>
      ))}
      {idea ? (
        <>
          <span class="tsep" />
          <button class="flat tool locked" title={idea.title} onClick={() => pick(c, idea.kind)}>
            <Icon id={idea.icon} big />
            <span class="name">{idea.name}</span>
            <span class="price">{idea.label}</span>
          </button>
        </>
      ) : null}
      <span class="tsep" />
      {tool.kind !== 'idle' || c.view.selection.value !== null ? (
        <button class="flat tool mini cancel" title="Put the tool down, or close the selection (Esc)" onClick={() => cancel(c.view)}>
          <Icon id="cross" big />
          <span class="name">Cancel</span>
        </button>
      ) : null}
      <button class={`flat tool mini ${vm.expand.poor ? 'poor' : ''}`} title={vm.expand.title} onClick={() => send(c, { t: 'room.expand' })}>
        <Icon id="crane" big />
        <span class="name">Expand</span>
      </button>
      <button class={`flat tool mini ${overlay === 'heat' ? 'active' : ''}`} title="Heat map (H): hover a tile for its °C" onClick={() => runHud(c, { k: 'overlay', overlay: 'heat' })}>
        <Icon id="thermo" big />
        <span class="name">Heat</span>
      </button>
      <button class={`flat tool mini ${overlay === 'power' ? 'active' : ''}`} title="Power map (P): what draws what" onClick={() => runHud(c, { k: 'overlay', overlay: 'power' })}>
        <Icon id="bolt" big />
        <span class="name">Power</span>
      </button>
    </div>
  );
}

/** The sentence for the screen in use: a mouse's, or a finger's on the phone layout. */
const hint = (c: KeyContext, mouse: string, finger: string): string => (c.view.compact.value ? finger : mouse);
const PERCENT = 100;

/** The Selected column with a build item in hand: what it is, what it does and what it costs. */
function InHand({ c }: { c: KeyContext }) {
  c.store.rev.value; // follow the game: a component that reads a signal is skipped when its parent re-renders
  const tool = c.view.tool.value;
  const g = c.store.game;
  if (tool.kind === 'cable') {
    return (
      <Group caption="Selected">
        <div class="sel-head"><Icon id="plug" big /><span class="grow"><b>Cable</b><span class="muted">{hint(c, 'Click a rack, shelf or switch, then the next one.', 'Tap a rack, shelf or switch, then the next one.')}</span></span></div>
        <div class="lead">Linked racks pool their compute into one cluster. Each hop past two costs a little of it.</div>
        <div class="lead muted">{hint(c, 'Esc or a right click puts it down.', 'The Cancel button in the toolbar puts it down.')}</div>
      </Group>
    );
  }
  if (tool.kind !== 'build') return null;
  const kind = tool.item;
  const def = BUILD_DEFS[kind];
  const price = priceOf(kind, derive(g).mods);
  return (
    <>
      <Group caption="Selected">
        <div class="sel-head"><Icon id={ENTITY_ICON[kind]} big /><span class="grow"><b>{def.label}</b><span class="muted">{blurbOf(g, kind)}</span></span></div>
        <div class="lead muted">{hint(c, 'Click a free floor tile to place it. Esc or a right click puts it down.', 'Tap a free floor tile to place it. The Cancel button in the toolbar puts it down.')}</div>
      </Group>
      <Group caption="Cost">
        <div class="row"><span>Each</span><b class={g.world.cash < price ? 'neg' : ''}>{formatMoney(price)}</b></div>
        <div class="row"><span>Cash</span><span>{formatMoney(Math.floor(g.world.cash))}</span></div>
      </Group>
    </>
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
      <Group caption="The room" class="room-glance">
        <div class="lead">{vm.lead}</div>
        {vm.clusters.length ? (
          <div class="room-rows">
            {vm.clusters.map((k) => (
              <button key={k.id} class="flat room-row" title={`Cluster #${k.id}: ${k.work}. ${hint(c, 'Click', 'Tap')} to select it.`} onClick={() => pickRack(c, k.rack)}>
                <span class="cluster-dot" style={{ background: k.color }} />
                <span class="work"><Icon id={k.icon} /> {k.work}</span>
                <span class="line">
                  <span class="muted">{k.kit}</span>
                  {k.status ? <span class={k.status.tone}>{k.status.text}</span> : null}
                </span>
                <Progress pct={k.load.pct} tone={k.load.tone} slim title={`${k.load.text} compute in use this hour`} />
                <span class="mono">{k.load.text}</span>
              </button>
            ))}
          </div>
        ) : null}
      </Group>
      {vm.trouble.length ? (
        <Group caption="Needs a hand">
          {vm.trouble.map((t) => (
            <div class="row trouble-row" key={t.id}>
              <span><Icon id={t.icon} /> {t.text}</span>
              <button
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
        </Group>
      ) : null}
      <div class="hint">{hint(c, 'Click a rack, shelf or machine in the room to see it here, or pick something to build from the toolbar.', 'Tap a rack, shelf or machine in the room to see it here, or pick something to build from the toolbar.')}</div>
    </>
  );
}

function Selected({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const vm = inspectorVM(c.store.game, c.view.selection.value, c.view.confirm.value);
  const tool = c.view.tool.value;
  return (
    <div class="selected-col">
      {tool.kind !== 'idle' ? <InHand c={c} /> : vm ? <Properties c={c} vm={vm} /> : <Overview c={c} />}
    </div>
  );
}

/**
 * The zoom as a button (M110): a click fits the whole room in the window, or goes back to 100% where it already
 * fits (keys 0 and Home). The camera is no signal, so the cell follows it a frame at a time, re-rendering only when
 * the zoom changed.
 */
function ZoomCell({ c }: { c: KeyContext }) {
  const [zoom, setZoom] = useState(c.view.camera.zoom);
  useEffect(() => addFrameHook(() => setZoom(c.view.camera.zoom)), [c]);
  const room = c.store.game.world.room;
  const fitted = zoom === fitStep(room, c.view.viewport);
  const click = (): void => {
    if (fitted) resetCamera(c.view.camera, room, c.view.viewport);
    else fitRoom(c.view.camera, room, c.view.viewport);
    setZoom(c.view.camera.zoom);
  };
  return (
    <button class="flat zoom-cell" title={fitted ? 'Back to 100% (Home)' : 'Fit the whole room in the window (0)'} onClick={click}>
      {Math.round(zoom * PERCENT)}%
    </button>
  );
}

function StatusBar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const g = c.store.game;
  const w = g.world;
  const hover = c.view.hover.value;
  const tool = c.view.tool.value;
  const inRoom = hover !== null && hover.x >= 0 && hover.y >= 0 && hover.x < w.room.cols && hover.y < w.room.rows;
  const temp = inRoom ? w.room.temps[hover.y * w.room.cols + hover.x] : undefined;
  const on = inRoom ? entityAt(g, hover.x, hover.y) : undefined;
  const what = tool.kind === 'build' ? `Placing ${BUILD_DEFS[tool.item].label}` : tool.kind === 'cable' ? 'Laying cable' : 'Ready';
  return (
    <>
      <span class="grow">{what}</span>
      <span>{inRoom ? `Tile ${hover.x}, ${hover.y}${temp !== undefined ? ` · ${temp.toFixed(1)}°C` : ''}${on ? ` · ${BUILD_DEFS[on.kind].label}` : ''}` : `${w.room.cols}×${w.room.rows} room`}</span>
      <ZoomCell c={c} />
    </>
  );
}

export function ServerRoom({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const banner = bankruptBanner(c.store.game);
  return (
    <div class="room-prog">
      <Toolbar c={c} />
      <div class="room-split">
        <div class="room-view">
          <Stage c={c} />
          {banner ? <div class="bankrupt-line">{banner}</div> : null}
        </div>
        <Selected c={c} />
      </div>
    </div>
  );
}

/** The status bar's fields (the window frame draws them). */
export function ServerRoomStatus({ c }: { c: KeyContext }) {
  return <StatusBar c={c} />;
}
