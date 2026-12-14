// The Server Room program (DESIGN §27.4, §30.2): the build toolbar across the top, the room's canvas filling the
// rest, and a status strip at its foot (what is in hand, the tile under the pointer, the heat and power maps, the
// zoom). The selection's
// property sheet sits in the context rail (./RoomSide.tsx). The view-models decide everything; this draws them.
import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { BUILD_DEFS } from '../../text/labels';
import { dockVM } from '../../vm/dock';
import { fitRoom, isFitted, resetCamera } from '../../input/camera';
import { bankruptBanner } from '../../vm/screens';
import { entityAt } from '../../../core/index';
import { cancel } from '../../input/tools';
import { pick, pickCableTool, runHud, send } from '../shell';
import { addFrameHook, Stage } from '../Stage';
import { Icon } from '../kit';

/** Marks which ends of the tool strip have more tools past them, so the edge fades there. */
function markEnds(el: HTMLElement): void {
  const vertical = el.scrollHeight > el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
  const at = vertical ? el.scrollTop : el.scrollLeft;
  const room = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
  el.classList.toggle('more-start', at > 1);
  el.classList.toggle('more-end', at < room - 1);
  el.classList.toggle('down', vertical);
}

/** A mouse wheel turns the strip sideways, since a desktop mouse has no sideways wheel. */
function wheelStrip(e: WheelEvent): void {
  const el = e.currentTarget as HTMLElement;
  if (el.scrollWidth <= el.clientWidth + 1 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  el.scrollLeft += e.deltaY;
  e.preventDefault();
}

/**
 * The build toolbar (M117): the tools in a strip that scrolls (by wheel, drag or swipe) with a fade at an end that
 * has more, and Cancel and Expand pinned after it, so they never scroll away: on a phone the hints send the player to
 * Cancel. Late eras hold more tools than a 1280 px screen fits.
 */
function Toolbar({ c }: { c: KeyContext }) {
  c.store.rev.value;
  const strip = useRef<HTMLDivElement>(null);
  const vm = dockVM(c.store.game);
  // Tools come and go with the game; the window resizes on its own. The strip is there while the company runs.
  useLayoutEffect(() => {
    if (strip.current) markEnds(strip.current);
  });
  const running = vm !== null;
  useEffect(() => {
    const el = strip.current;
    if (!el) return undefined;
    const seen = new ResizeObserver(() => markEnds(el));
    seen.observe(el);
    return () => seen.disconnect();
  }, [running]);
  if (!vm) return <div class="toolbar" />;
  const tool = c.view.tool.value;
  const idea = vm.idea;
  return (
    <div class="toolbar" role="toolbar" aria-label="Build">
      <div class="tool-strip" ref={strip} onWheel={wheelStrip} onScroll={(e) => markEnds(e.currentTarget)}>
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
      </div>
      <span class="tsep" />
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
  const fitted = isFitted({ ...c.view.camera, zoom }, room, c.view.viewport);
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

/**
 * The room's two maps (H, P) as toggles beside the zoom (M117): they change how the room is drawn, not what is built,
 * so they sit with the view's other control rather than in the build toolbar, which then fits a 1280 px screen.
 */
function MapToggles({ c }: { c: KeyContext }) {
  const overlay = c.view.overlay.value;
  return (
    <span class="view-toggles" role="group" aria-label="Maps">
      <button class={`view-toggle ${overlay === 'heat' ? 'active' : ''}`} aria-pressed={overlay === 'heat'} title="Heat map (H): hover a tile for its °C" onClick={() => runHud(c, { k: 'overlay', overlay: 'heat' })}>
        <Icon id="thermo" /> Heat
      </button>
      <button class={`view-toggle ${overlay === 'power' ? 'active' : ''}`} aria-pressed={overlay === 'power'} title="Power map (P): what draws what" onClick={() => runHud(c, { k: 'overlay', overlay: 'power' })}>
        <Icon id="bolt" /> Power
      </button>
    </span>
  );
}

/** The room's status strip: what is in hand, the tile under the pointer, the maps and the zoom. */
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
      <MapToggles c={c} />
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
