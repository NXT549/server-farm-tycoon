// The Network program's world map (V23 M113, decision UI8; V21's globe, DESIGN §27.8.4, as a map): the picture
// (app/icons/world.ts) scaled by whole device pixels so every pixel stays square, the links and the projects drawn
// over it as a second picture, and a button on each place. The view-model (mapVM, app/vm/network.ts) decides
// everything; this draws it.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { gridUrl, worldUrl } from '../../icons/index';
import { WORLD_H, WORLD_W } from '../../icons/world';
import { mapOverlay, type MapPinVM, type MapVM } from '../../vm/network';
import { setProgram } from '../shell';
import { Icon } from '../win/kit';

/** The map is drawn at most this many times its pixels, and at least once. */
const MAX_SCALE = 5;
const MIN_SCALE = 1;
/** A pin's middle sits on the middle of its pixel. */
const HALF = 0.5;
/** A pin this far across the map has its label on its left, so the label stays on the map. */
const FLIP_FROM = 0.75;
/**
 * Below this scale (an upright phone) the labels would cover each other and run off the screen: the pins shrink, and
 * the places are a row of buttons under the map instead.
 */
const SMALL_BELOW = 2;

/**
 * The largest scale at which the map fits its box's width, in whole device pixels (on a phone's 3× screen the map can
 * be 1⅔ times its pixels and still be crisp). The box sits in a window body that keeps its scrollbar's gutter
 * (app/styles/programs.css), so the map growing a scrollbar can't shrink it back and forth.
 */
function useScale(): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(MIN_SCALE);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const device = Math.floor((el.clientWidth * dpr) / WORLD_W);
      setScale(Math.max(MIN_SCALE, Math.min(MAX_SCALE * dpr, device) / dpr));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, scale];
}

/** Where a place leads: HQ to the Server Room, a site or an open location to its card. */
function goTo(c: KeyContext, pin: MapPinVM): void {
  if (pin.kind === 'hq') {
    setProgram(c.view, 'room');
    return;
  }
  c.view.networkFocus.value = pin.key;
  c.view.networkTab.value = pin.kind === 'site' ? 'sites' : 'open';
}

/** A place's name, and a site's health in its colour. */
function PlaceText({ pin }: { pin: MapPinVM }) {
  return (
    <>
      {pin.label}
      {pin.kind === 'site' ? <b class={pin.tone}> {pin.note}</b> : null}
    </>
  );
}

function Pin({ c, pin, scale }: { c: KeyContext; pin: MapPinVM; scale: number }) {
  const left = (pin.x + HALF) * scale;
  const top = (pin.y + HALF) * scale;
  return (
    <button class={`map-pin ${pin.kind} ${pin.tone} ${pin.x > WORLD_W * FLIP_FROM ? 'flip' : ''}`} style={{ left: `${left}px`, top: `${top}px` }} title={pin.title} onClick={() => goTo(c, pin)} data-pin={pin.key}>
      <Icon id={pin.icon} />
      <span class="map-label"><PlaceText pin={pin} /></span>
    </button>
  );
}

export function WorldMap({ c, vm }: { c: KeyContext; vm: MapVM }) {
  const [ref, scale] = useScale();
  const overlay = mapOverlay(vm).join('\n');
  const over = useMemo(() => gridUrl(overlay.split('\n')), [overlay]);
  const w = WORLD_W * scale;
  const h = WORLD_H * scale;
  const small = scale < SMALL_BELOW;
  return (
    <div class="world-map-box" ref={ref}>
      <div class={`world-map ${small ? 'small' : ''}`} style={{ width: `${w}px`, height: `${h}px` }}>
        <img src={worldUrl()} width={w} height={h} alt="A map of the world" draggable={false} />
        <img src={over} width={w} height={h} alt="" draggable={false} />
        {vm.pins.map((p) => <Pin key={p.key} c={c} pin={p} scale={scale} />)}
      </div>
      {small ? (
        <div class="map-places">
          {vm.pins.map((p) => (
            <button key={p.key} class={`map-place ${p.kind}`} title={p.title} onClick={() => goTo(c, p)} data-place={p.key}>
              <Icon id={p.icon} /> <PlaceText pin={p} />
            </button>
          ))}
        </div>
      ) : null}
      <div class="map-legend">
        <span><span class="swatch hq" /> HQ</span>
        <span><span class="swatch site" /> Site, by health</span>
        <span><span class="swatch open" /> Not opened</span>
        {vm.marks.map((m) => (
          <span key={m.id} class={m.state === 'built' ? '' : m.state === 'building' ? 'building' : 'muted'} title={m.state === 'built' ? `${m.label}: built` : m.state === 'building' ? `${m.label}: ${m.pct}% built` : `${m.label}: not built (Projects tab)`}>
            <span class={`swatch mark-${m.id}`} /> {m.label}
            {m.state === 'building' ? ` ${m.pct}%` : ''}
          </span>
        ))}
      </div>
      <div class="muted">{vm.hint}</div>
    </div>
  );
}
