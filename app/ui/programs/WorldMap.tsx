// The Network program's world map (V23 M113, decision UI8; vector since M119, DESIGN §30.5): the land in the panel's
// colour on a dark sea (app/icons/world.ts), the projects and the links drawn over it as curves with traffic flowing
// along them, and a glowing button on each place. It fills its box's width at any size. The view-model (mapVM,
// app/vm/network.ts) decides everything; this draws it.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { KeyContext } from '../../input/keys';
import { DESERT, ICE, LAND, WATER, WORLD_H, WORLD_W, type MapPx } from '../../icons/world';
import { wrapX, type MapArc, type MapLine, type MapPinVM, type MapVM } from '../../vm/network';
import { setProgram } from '../shell';
import { Icon } from '../kit';

/** A pin this far across the map has its label on its left, so the label stays on the map. */
const FLIP_FROM = 0.75;
/**
 * Below this width (an upright phone) the labels would cover each other and run off the screen: the pins shrink, and
 * the places are a row of buttons under the map instead.
 */
const SMALL_BELOW = 420;
const PERCENT = 100;
const VIEW_BOX = `0 0 ${WORLD_W} ${WORLD_H}`;
const LAT_TOP = 84;
const LAT_SPAN = 144;
const GRID_DEG = 30;

/** The graticule: a meridian and a parallel every 30 degrees. */
const GRATICULE = (() => {
  let d = '';
  for (let lon = -180 + GRID_DEG; lon < 180; lon += GRID_DEG) {
    const x = ((lon + 180) / 360) * WORLD_W;
    d += `M${x.toFixed(2)} 0V${WORLD_H}`;
  }
  for (let lat = 60; lat > -60; lat -= GRID_DEG) {
    const y = ((LAT_TOP - lat) / LAT_SPAN) * WORLD_H;
    d += `M0 ${y.toFixed(2)}H${WORLD_W}`;
  }
  return d;
})();

const f2 = (v: number): string => v.toFixed(2);

/** An arc's path data, moved `shift` map units across. */
function arcPath(a: MapArc, shift: number): string {
  return `M${f2(a.from[0] + shift)} ${f2(a.from[1])}Q${f2(a.ctrl[0] + shift)} ${f2(a.ctrl[1])} ${f2(a.to[0] + shift)} ${f2(a.to[1])}`;
}

/** Where an arc crosses an edge it is drawn again a map's width over, so it leaves one edge and comes in at the other. */
function shiftsOf(a: MapArc): number[] {
  if (a.to[0] < 0) return [0, WORLD_W];
  if (a.to[0] > WORLD_W) return [0, -WORLD_W];
  return [0];
}

function linePath(pts: readonly MapPx[]): string {
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f2(x)} ${f2(y)}`).join('');
}

/** The width of the map's box, followed as it changes. */
function useWidth(): [{ current: HTMLDivElement | null }, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(SMALL_BELOW);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = (): void => setWidth(el.clientWidth);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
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

function Pin({ c, pin }: { c: KeyContext; pin: MapPinVM }) {
  const left = (pin.x / WORLD_W) * PERCENT;
  const top = (pin.y / WORLD_H) * PERCENT;
  return (
    <button class={`map-pin ${pin.kind} ${pin.tone} ${pin.x > WORLD_W * FLIP_FROM ? 'flip' : ''}`} style={{ left: `${left}%`, top: `${top}%` }} title={pin.title} onClick={() => goTo(c, pin)} data-pin={pin.key}>
      <Icon id={pin.icon} />
      <span class="map-label"><PlaceText pin={pin} /></span>
    </button>
  );
}

function Line({ line }: { line: MapLine }) {
  return <path class={`map-line ${line.kind}`} d={linePath(line.pts)} />;
}

export function WorldMap({ c, vm }: { c: KeyContext; vm: MapVM }) {
  const [ref, width] = useWidth();
  const small = width < SMALL_BELOW;
  return (
    <div class="world-map-box" ref={ref}>
      <div class={`world-map ${small ? 'small' : ''}`}>
        <svg class="world-svg" viewBox={VIEW_BOX} preserveAspectRatio="xMidYMid meet" role="img" aria-label="A map of the world">
          <defs>
            <clipPath id="world-land">
              <path d={LAND} />
            </clipPath>
          </defs>
          <rect class="sea" width={WORLD_W} height={WORLD_H} />
          <path class="graticule" d={GRATICULE} />
          <path class="land" d={LAND} />
          <g clip-path="url(#world-land)">
            <path class="desert" d={DESERT} />
            <path class="ice" d={ICE} />
          </g>
          <path class="water" d={WATER} />
          <path class="coast" d={LAND} />
          {vm.marks.map((m) => (
            <g key={m.id} class={`map-mark ${m.id}`}>
              {m.lines.map((l, i) => <Line key={i} line={l} />)}
              {m.dots.map((d, i) =>
                d.kind === 'edge' ? (
                  <rect key={i} class="map-dot edge" x={d.x - 0.9} y={d.y - 0.9} width={1.8} height={1.8} rx={0.3} />
                ) : (
                  <g key={i} class="map-dot bird" transform={`translate(${f2(wrapX(d.x))} ${f2(d.y)})`}>
                    <rect x={-1.6} y={-0.35} width={3.2} height={0.7} rx={0.2} />
                    <circle r={0.6} />
                  </g>
                ),
              )}
            </g>
          ))}
          {vm.links.map((l) =>
            shiftsOf(l.arc).map((shift) => (
              <g key={`${l.site}:${shift}`} class={`map-link ${l.tone}`}>
                <path class="wire" d={arcPath(l.arc, shift)} />
                <path class="flow" d={arcPath(l.arc, shift)} />
              </g>
            )),
          )}
        </svg>
        {vm.pins.map((p) => <Pin key={p.key} c={c} pin={p} />)}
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
