// The Server Room program (DESIGN §27.4, §30.2): the build toolbar across the top, the room's canvas filling the
// rest, and a status strip at its foot (what is in hand, the tile under the pointer, the zoom). The selection's
// property sheet sits in the context rail (./RoomSide.tsx). The view-models decide everything; this draws them.
import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { BUILD_DEFS } from '../../text/labels';
import { dockVM } from '../../vm/dock';
import { fitRoom, fitStep, resetCamera } from '../../input/camera';
import { bankruptBanner } from '../../vm/screens';
import { entityAt } from '../../../core/index';
import { cancel } from '../../input/tools';
import { pick, pickCableTool, runHud, send } from '../shell';
import { addFrameHook, Stage } from '../Stage';
import { Icon } from '../kit';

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
            <button key={t.kind} data-tut={`build-${t.kind}`} class={`tool ${tool.kind === 'build' && tool.item === t.kind ? 'active' : ''} ${t.poor ? 'poor' : ''}`} title={t.title} onClick={() => pick(c, t.kind)}>
              <Icon id={t.icon} big />
              <span class="name">{t.name}</span>
              <span class="price">{t.price}</span>
            </button>
          ))}
          {grp.cable ? (
            <button key="cable" class={`tool ${tool.kind === 'cable' ? 'active' : ''}`} title={grp.cable.title} onClick={() => pickCableTool(c)}>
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
          <button class="tool locked" title={idea.title} onClick={() => pick(c, idea.kind)}>
            <Icon id={idea.icon} big />
            <span class="name">{idea.name}</span>
            <span class="price">{idea.label}</span>
          </button>
        </>
      ) : null}
      <span class="tsep grow" />
      {tool.kind !== 'idle' || c.view.selection.value !== null ? (
        <button class="tool mini cancel" title="Put the tool down, or close the selection (Esc)" onClick={() => cancel(c.view)}>
          <Icon id="cross" big />
          <span class="name">Cancel</span>
        </button>
      ) : null}
      <button class={`tool mini ${vm.expand.poor ? 'poor' : ''}`} title={vm.expand.title} onClick={() => send(c, { t: 'room.expand' })}>
        <Icon id="crane" big />
        <span class="name">Expand</span>
      </button>
      <button class={`tool mini ${overlay === 'heat' ? 'active' : ''}`} title="Heat map (H): hover a tile for its °C" onClick={() => runHud(c, { k: 'overlay', overlay: 'heat' })}>
        <Icon id="thermo" big />
        <span class="name">Heat</span>
      </button>
      <button class={`tool mini ${overlay === 'power' ? 'active' : ''}`} title="Power map (P): what draws what" onClick={() => runHud(c, { k: 'overlay', overlay: 'power' })}>
        <Icon id="bolt" big />
        <span class="name">Power</span>
      </button>
    </div>
  );
}

const PERCENT = 100;

/**
 * The zoom as a button (M110): a click fits the whole room in the view, or goes back to 100% where it already fits
 * (keys 0 and Home). The camera is no signal, so the cell follows it a frame at a time, re-rendering only when the
 * zoom changed.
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
    <button class="zoom-cell" title={fitted ? 'Back to 100% (Home)' : 'Fit the whole room in the view (0)'} onClick={click}>
      {Math.round(zoom * PERCENT)}%
    </button>
  );
}

/** The room's status strip: what is in hand, the tile under the pointer, the zoom. */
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
    <div class="room-status">
      <span class="grow">{what}</span>
      <span>{inRoom ? `Tile ${hover.x}, ${hover.y}${temp !== undefined ? ` · ${temp.toFixed(1)}°C` : ''}${on ? ` · ${BUILD_DEFS[on.kind].label}` : ''}` : `${w.room.cols}×${w.room.rows} room`}</span>
      <ZoomCell c={c} />
    </div>
  );
}

export function ServerRoom({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const banner = bankruptBanner(c.store.game);
  return (
    <div class="room-prog">
      <Toolbar c={c} />
      <div class="room-view">
        <Stage c={c} />
        {banner ? <div class="bankrupt-line">{banner}</div> : null}
        <StatusBar c={c} />
      </div>
    </div>
  );
}
