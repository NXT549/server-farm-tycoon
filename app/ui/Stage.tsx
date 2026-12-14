// The room canvas (rebuild step 7.1; inside the Server Room since V21, DESIGN §27.4; drawn since step 9.1). It owns
// the viewport size and the pointer while it is on screen, and draws the room each frame through RoomRenderer. The
// keyboard is the desktop's (app/ui/desktop/Desktop.tsx), so keys work in every program. While a build tool is in
// hand the canvas's tooltip is the refusal a click there would get, word for word (DESIGN §27.6).
import { BALANCE } from '../../content/index';
import { useEffect, useRef } from 'preact/hooks';
import { check, type Game, type GameEvent } from '../../core/index';
import { Fx } from '../canvas/layers/fx';
import { RoomRenderer } from '../canvas/renderer';
import { frameRoom, PHONE_FIT_MIN } from '../input/camera';
import { attachPointer } from '../input/dom';
import { Held, panHeld, type KeyContext } from '../input/keys';
import { PointerController } from '../input/pointer';
import { reasonText } from '../text/en';
import { BUILD_DEFS } from '../text/labels';

export interface StageProps {
  c: KeyContext;
  /** Called after every size change, so the first frame after a resize is drawn at the new size. */
  onResize?: () => void;
}

/** The held movement keys: one set per page, filled by the desktop's keyboard listener. */
export const held = new Held();

type FrameHook = (dtMs: number, now: number) => void;
const hooks = new Set<FrameHook>();

/** Something to run every frame after the pan (the room canvases). Returns the function that removes it. */
export function addFrameHook(h: FrameHook): () => void {
  hooks.add(h);
  return () => void hooks.delete(h);
}

/** DEV: a frozen clock for the art, so screenshot baselines don't depend on when they were taken. */
let frozenNow: number | null = null;
export function freezeFrameClock(now: number | null): void {
  frozenNow = now;
}
const frameNow = (): number => frozenNow ?? performance.now();

/** What the loop calls each frame: pan by the held keys, keep the hover tile under the pointer, draw. */
export const stageFrame: { run: (dtMs: number) => void } = { run: () => undefined };

let refreshHover: () => void = () => undefined;
let lastRoomDraw = 0;
let bench: ((frames: number) => number) | null = null;
let paints: () => number = () => 0;
let effects: Fx | null = null;

/** The last frame's room draw time, in ms (the perf readout and the frame-budget check). */
export function roomDrawMs(): number {
  return lastRoomDraw;
}

/** How many times the room's static layer has been painted (it should be once per room shape). */
export function roomStaticPaints(): number {
  return paints();
}

/** DEV: draws the room `frames` times back to back and returns the median draw time in ms (the frame budget). */
export function benchRoom(frames: number): number {
  return bench ? bench(frames) : Number.NaN;
}

/**
 * DEV (M112): fills the room's effects to the brim (the frame budget), says how many are alive, and plays the
 * effects of events as if a tick had reported them (checking the art in the preview).
 */
export const roomFx = {
  fill: (game: Game): void => effects?.fill(game),
  live: (): number => effects?.live ?? 0,
  play: (game: Game, events: readonly GameEvent[]): void => effects?.feed(game, events),
};

/** Set by the desktop while it is up: the context the frame hook pans with. */
export function setFrameContext(c: KeyContext | null): void {
  stageFrame.run = c
    ? (dtMs) => {
        panHeld(c, held, dtMs);
        const [dx, dy] = held.vector();
        if (dx !== 0 || dy !== 0) refreshHover();
        const now = frameNow();
        for (const h of hooks) h(dtMs, now);
      }
    : () => undefined;
}

/** The tooltip over the room: what a click would do or why it would be refused, while a tool is in hand. */
function tipFor(c: KeyContext): string {
  const tool = c.view.tool.value;
  const hover = c.view.hover.value;
  if (tool.kind !== 'build' || !hover) return '';
  const reason = check(c.store.game, { t: 'place', kind: tool.item, x: hover.x, y: hover.y });
  return reason ? reasonText(reason, 'place') : `Place a ${BUILD_DEFS[tool.item].label} here`;
}

export function Stage({ c, onResize }: StageProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const pointer = new PointerController(c.store, c.view);
    const size = (): void => {
      const r = canvas.getBoundingClientRect();
      c.view.viewport.w = r.width;
      c.view.viewport.h = r.height;
      onResize?.();
    };
    size();
    const observer = new ResizeObserver(size);
    observer.observe(canvas);
    const detach = attachPointer(canvas, pointer);
    refreshHover = () => pointer.refreshHover();
    // The effects (M112): fed each tick's events while the room is on screen, and off under Reduced motion and while
    // the frame clock is frozen, so the screenshot baselines hold.
    const fx = new Fx();
    effects = fx;
    fx.feed(c.store.game, []);
    const offTick = c.store.onTick((game, events) => fx.feed(game, events));
    const offCommand = c.store.onCommand((_cmd, events) => fx.feed(c.store.game, events));
    const renderer = new RoomRenderer(canvas, () => performance.now(), fx);
    let tip = '';
    let shape = '';
    const scene = () => {
      const v = c.view;
      const still = v.settings.value.reducedMotion;
      return { camera: v.camera, viewport: v.viewport, overlay: v.overlay.value, selection: v.selection.value, tool: v.tool.value, hover: v.hover.value, still, temps: v.debug.value.temps, effects: !still && frozenNow === null };
    };
    paints = () => renderer.staticPaints;
    bench = (frames) => {
      const times: number[] = [];
      for (let i = 0; i < frames; i++) {
        renderer.draw(c.store.game, scene(), { now: frameNow(), dtMs: 0 });
        times.push(renderer.lastDrawMs);
      }
      times.sort((a, b) => a - b);
      return times[Math.floor(times.length / 2)] ?? Number.NaN;
    };
    // A phone draws the room at about half the frame rate: the scene moves slowly, and the battery and the heat matter.
    let owed = 0;
    const off = addFrameHook((frameMs, now) => {
      const v = c.view;
      owed += frameMs;
      if (v.compact.value && owed < BALANCE.ui.phoneFrameMs) return;
      const dtMs = owed;
      owed = 0;
      // A new room (the first frame, an era move, an expansion, a load) is centred in the view, zoomed out until it
      // fits if it doesn't (M110): a phone no further than its own start, where a finger can still pick a tile.
      const room = c.store.game.world.room;
      const key = `${room.cols}x${room.rows}`;
      if (key !== shape && v.viewport.w > 0) {
        shape = key;
        frameRoom(v.camera, room, v.viewport, v.compact.value ? PHONE_FIT_MIN : undefined);
        refreshHover();
      }
      renderer.draw(c.store.game, scene(), { now, dtMs });
      lastRoomDraw = renderer.lastDrawMs;
      const next = tipFor(c);
      if (next !== tip) {
        tip = next;
        canvas.title = next;
      }
    });
    return () => {
      off();
      offTick();
      offCommand();
      if (effects === fx) effects = null;
      bench = null;
      paints = () => 0;
      refreshHover = () => undefined;
      detach();
      observer.disconnect();
    };
  }, [c, onResize]);

  return <canvas id="room" ref={ref} />;
}
