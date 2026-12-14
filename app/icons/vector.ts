// The icons as vector drawings (DESIGN §30.4, decision LK2): each a few paths on a 24-unit grid, stroked and
// filled in the text's colour (currentColor), so one drawing serves every size, state and era accent. Pure string
// work, no DOM, so the tests read it under Node. Original drawings; none is a copy of a product's icon.
//
// A drawing has up to three layers, drawn in this order: `wash` (a faint fill of the body, evenodd so a ring is a
// ring), `line` (the stroke) and `solid` (small filled marks: LEDs, pips, a needle's hub). Path data uses absolute
// commands only (M L H V C Q A Z), which the tests check stay on the grid.

/** One icon: path data per layer. */
export interface IconDrawing {
  readonly line: string;
  readonly wash?: string;
  readonly solid?: string;
}

/** The grid every drawing is made on. */
export const ICON_GRID = 24;

const MID = ICON_GRID / 2;
const DEG = Math.PI / 180;

/** A coordinate, rounded to 2 places (and never "-0"). */
const n = (v: number): string => String(Math.round(v * 100) / 100 + 0);
const pt = (x: number, y: number): string => `${n(x)} ${n(y)}`;

/** The point at an angle on a circle: degrees clockwise from twelve o'clock. */
function at(cx: number, cy: number, r: number, deg: number): [number, number] {
  return [cx + r * Math.sin(deg * DEG), cy - r * Math.cos(deg * DEG)];
}

/** Points (x, y, x, y, …) joined by straight lines. */
export function pl(...xy: number[]): string {
  let d = '';
  for (let i = 0; i + 1 < xy.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${pt(xy[i] ?? 0, xy[i + 1] ?? 0)}`;
  return d;
}

/** The same, closed. */
export const pg = (...xy: number[]): string => `${pl(...xy)}Z`;

/** A rectangle, its corners rounded by r. */
export function rect(x: number, y: number, w: number, h: number, r = 0): string {
  const k = Math.min(r, w / 2, h / 2);
  if (k <= 0) return pg(x, y, x + w, y, x + w, y + h, x, y + h);
  const a = `A${n(k)} ${n(k)} 0 0 1`;
  return `M${pt(x + k, y)}H${n(x + w - k)}${a} ${pt(x + w, y + k)}V${n(y + h - k)}${a} ${pt(x + w - k, y + h)}H${n(x + k)}${a} ${pt(x, y + h - k)}V${n(y + k)}${a} ${pt(x + k, y)}Z`;
}

/** An ellipse, as two half arcs. */
export function ell(cx: number, cy: number, rx: number, ry: number): string {
  const a = `A${n(rx)} ${n(ry)} 0 1 1`;
  return `M${pt(cx - rx, cy)}${a} ${pt(cx + rx, cy)}${a} ${pt(cx - rx, cy)}Z`;
}

/** A circle. */
export const circ = (cx: number, cy: number, r: number): string => ell(cx, cy, r, r);

/** Several dots of one size (a solid layer's LEDs and pips). */
export function dots(r: number, ...xy: number[]): string {
  let d = '';
  for (let i = 0; i + 1 < xy.length; i += 2) d += circ(xy[i] ?? 0, xy[i + 1] ?? 0, r);
  return d;
}

/** An arc drawn clockwise from one angle to another (degrees clockwise from twelve o'clock). */
export function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x0, y0] = at(cx, cy, r, from);
  const [x1, y1] = at(cx, cy, r, to);
  const sweep = (((to - from) % 360) + 360) % 360;
  return `M${pt(x0, y0)}A${n(r)} ${n(r)} 0 ${sweep > 180 ? 1 : 0} 1 ${pt(x1, y1)}`;
}

/** A closed polygon whose corners are rounded by r (a quadratic curve through each corner). */
export function rpoly(r: number, ...xy: number[]): string {
  const p: [number, number][] = [];
  for (let i = 0; i + 1 < xy.length; i += 2) p.push([xy[i] ?? 0, xy[i + 1] ?? 0]);
  let d = '';
  p.forEach(([x, y], i) => {
    const [px, py] = p[(i + p.length - 1) % p.length] ?? [x, y];
    const [nx, ny] = p[(i + 1) % p.length] ?? [x, y];
    const l1 = Math.hypot(px - x, py - y);
    const l2 = Math.hypot(nx - x, ny - y);
    const k1 = Math.min(r, l1 / 2) / l1;
    const k2 = Math.min(r, l2 / 2) / l2;
    d += `${i === 0 ? 'M' : 'L'}${pt(x + (px - x) * k1, y + (py - y) * k1)}Q${pt(x, y)} ${pt(x + (nx - x) * k2, y + (ny - y) * k2)}`;
  });
  return `${d}Z`;
}

/** A star (or a burst): points alternate between the outer radii (cycled) and the inner radius. */
export function burst(cx: number, cy: number, outer: readonly number[], inner: number, points: number, deg = 0): string {
  const xy: number[] = [];
  for (let i = 0; i < points; i++) {
    xy.push(...at(cx, cy, outer[i % outer.length] ?? inner, deg + (360 * i) / points));
    xy.push(...at(cx, cy, inner, deg + (360 * (i + 0.5)) / points));
  }
  return pg(...xy);
}

/** A cog: `teeth` flat teeth between the root and tip radii. */
export function cog(cx: number, cy: number, tip: number, root: number, teeth: number): string {
  const xy: number[] = [];
  const step = 360 / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    xy.push(...at(cx, cy, root, a - 0.3 * step), ...at(cx, cy, tip, a - 0.17 * step), ...at(cx, cy, tip, a + 0.17 * step), ...at(cx, cy, root, a + 0.3 * step));
  }
  return pg(...xy);
}

/** Turns path data (absolute M L H V C Q A Z) clockwise by deg about a point (the grid's middle by default), then
 *  moves it by (dx, dy). */
export function turn(d: string, deg: number, cx = MID, cy = MID, dx = 0, dy = 0): string {
  const cos = Math.cos(deg * DEG);
  const sin = Math.sin(deg * DEG);
  const p = (x: number, y: number): string => pt(cx + dx + (x - cx) * cos - (y - cy) * sin, cy + dy + (x - cx) * sin + (y - cy) * cos);
  const toks = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  let i = 0;
  let cmd = '';
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let out = '';
  const num = (): number => Number(toks[i++]);
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i] ?? '')) cmd = toks[i++] ?? '';
    if (cmd === 'Z') {
      out += 'Z';
      [x, y] = [sx, sy];
      continue;
    }
    if (cmd === 'M' || cmd === 'L') {
      [x, y] = [num(), num()];
      if (cmd === 'M') [sx, sy] = [x, y];
      out += cmd + p(x, y);
    } else if (cmd === 'H' || cmd === 'V') {
      if (cmd === 'H') x = num();
      else y = num();
      out += `L${p(x, y)}`;
    } else if (cmd === 'C' || cmd === 'Q') {
      const pairs = cmd === 'C' ? 3 : 2;
      out += cmd;
      for (let k = 0; k < pairs; k++) {
        [x, y] = [num(), num()];
        out += `${k ? ' ' : ''}${p(x, y)}`;
      }
    } else if (cmd === 'A') {
      const [rx, ry, rot, large, sweep] = [num(), num(), num(), num(), num()];
      [x, y] = [num(), num()];
      out += `A${n(rx)} ${n(ry)} ${rx === ry ? 0 : n(rot + deg)} ${large} ${sweep} ${p(x, y)}`;
    } else {
      throw new Error(`turn: unsupported command "${cmd}"`);
    }
  }
  return out;
}

// ---- Shapes used by more than one drawing ----

/** A page with its top-right corner folded. */
const sheet = (x: number, y: number, w: number, h: number, fold: number): string =>
  `M${pt(x + 2, y)}H${n(x + w - fold)}L${pt(x + w, y + fold)}V${n(y + h - 2)}A2 2 0 0 1 ${pt(x + w - 2, y + h)}H${n(x + 2)}A2 2 0 0 1 ${pt(x, y + h - 2)}V${n(y + 2)}A2 2 0 0 1 ${pt(x + 2, y)}Z`;

/** The speaker's body: a box and a cone. */
const SPEAKER = rpoly(0.8, 3.5, 9, 7.5, 9, 12.5, 4.5, 12.5, 19.5, 7.5, 15, 3.5, 15);

/** A flame standing on (12, base), h tall. */
const flame = (base: number, h: number, w: number): string => {
  const s = h / 18;
  const y = (v: number): string => n(base - v * s);
  const x = (v: number): string => n(MID + (v - MID) * (w / 14));
  return `M${x(12)} ${y(0)}C${x(8)} ${y(0)} ${x(5)} ${y(2.7)} ${x(5)} ${y(6.5)}C${x(5)} ${y(10.5)} ${x(8.5)} ${y(12.5)} ${x(9)} ${y(16.5)}C${x(11.5)} ${y(15)} ${x(12.5)} ${y(12.5)} ${x(12.5)} ${y(10.5)}C${x(13.5)} ${y(11.5)} ${x(14)} ${y(12.7)} ${x(14)} ${y(14)}C${x(17)} ${y(12)} ${x(19)} ${y(9)} ${x(19)} ${y(6.5)}C${x(19)} ${y(2.7)} ${x(16)} ${y(0)} ${x(12)} ${y(0)}Z`;
};

/** One fan blade pointing up from the middle, turned to a. */
const blade = (cx: number, cy: number, len: number, a: number): string =>
  turn(`M${pt(cx, cy)}C${pt(cx - 1.6, cy - len * 0.35)} ${pt(cx - 1.4, cy - len * 0.85)} ${pt(cx, cy - len)}C${pt(cx + 1.4, cy - len * 0.85)} ${pt(cx + 1.6, cy - len * 0.35)} ${pt(cx, cy)}Z`, a, cx, cy);

/** The snowflake's six arms, each with a V near its end. */
const snowflake = (cx: number, cy: number, r: number): string => {
  let d = '';
  for (let a = 0; a < 360; a += 60) {
    d += pl(cx, cy, ...at(cx, cy, r, a));
    const [vx, vy] = at(cx, cy, r * 0.6, a);
    const [lx, ly] = at(vx, vy, r * 0.32, a - 45);
    const [rx, ry] = at(vx, vy, r * 0.32, a + 45);
    d += pl(lx, ly, vx, vy, rx, ry);
  }
  return d;
};

const GLOBE = circ(12, 12, 9.5);
const COG = cog(12, 12, 9.75, 7.4, 8);

// ---- The drawings ----

export const ICONS = {
  // ---- Computers and the shell ----
  /** A PC tower: the Basement's servers. */
  tower: { line: rect(6.5, 2.5, 11, 19, 2) + pl(9.5, 6.5, 14.5, 6.5) + pl(9.5, 9.5, 14.5, 9.5) + circ(12, 16, 1.6), wash: rect(6.5, 2.5, 11, 19, 2) },
  /** A monitor on its stand: the room's servers and anything "a machine". */
  computer: { line: rect(2.5, 3.5, 19, 13, 2) + pl(12, 16.5, 12, 20.5) + pl(8, 20.5, 16, 20.5), wash: rect(2.5, 3.5, 19, 13, 2) },
  /** A gauge: the company's overview. */
  dashboard: {
    line: arc(12, 14, 9, 240, 120) + pl(12, 14, 16, 9.5),
    wash: `M12 14L${pt(...at(12, 14, 9, 240))}A9 9 0 1 1 ${pt(...at(12, 14, 9, 120))}Z`,
    solid: circ(12, 14, 1.9),
  },
  /** A floor plan: two rows of racks, and a door drawn the architect's way. The Server Room. */
  room: {
    line: 'M12.5 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3H19A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21' + pl(19, 21, 19, 15) + 'M19 15A6 6 0 0 0 13 21',
    wash: rect(3, 3, 18, 18, 2),
    solid: rect(6.25, 6.25, 2.5, 7.75, 0.7) + rect(10.75, 6.25, 2.5, 7.75, 0.7) + rect(15.25, 6.25, 2.5, 7.75, 0.7),
  },
  /** A server rack with three machines in it. */
  rack: { line: rect(4.5, 2.5, 15, 19, 2), wash: rect(4.5, 2.5, 15, 19, 2), solid: rect(7.5, 5.5, 9, 2.75, 0.8) + rect(7.5, 10.6, 9, 2.75, 0.8) + rect(7.5, 15.75, 9, 2.75, 0.8) },
  /** A wire shelf with towers on it. */
  shelf: {
    line: pl(3.5, 2.5, 3.5, 21.5) + pl(20.5, 2.5, 20.5, 21.5) + pl(3.5, 11.5, 20.5, 11.5) + pl(3.5, 20.5, 20.5, 20.5),
    solid: rect(6.5, 4.5, 4, 5.5, 1) + rect(13, 4.5, 4, 5.5, 1) + rect(6.5, 13.5, 4, 5.5, 1),
  },
  /** A network switch with its ports. */
  netSwitch: {
    line: rect(2.5, 7, 19, 10, 2),
    wash: rect(2.5, 7, 19, 10, 2),
    solid: rect(5.5, 10.75, 2.5, 2.5, 0.5) + rect(9.25, 10.75, 2.5, 2.5, 0.5) + rect(13, 10.75, 2.5, 2.5, 0.5) + circ(18.25, 12, 1.1),
  },
  /** A hard drive: its platter and arm. */
  drive: { line: rect(4, 2.5, 16, 19, 2) + circ(12, 10, 4.75) + pl(16.5, 18.5, 13.25, 12.25), wash: rect(4, 2.5, 16, 19, 2), solid: circ(12, 10, 1.3) },
  /** A keyboard. */
  keyboard: {
    line: rect(2.5, 6, 19, 12, 2) + pl(8, 14.75, 16, 14.75),
    wash: rect(2.5, 6, 19, 12, 2),
    solid: dots(0.95, 6, 9.5, 9.33, 9.5, 12.67, 9.5, 16, 9.5, 6, 12.1, 9.33, 12.1, 12.67, 12.1, 16, 12.1, 18, 12.1),
  },
  /** A console window with a prompt. */
  console: { line: rect(2.5, 3.5, 19, 17, 2) + pl(6.5, 9, 9.5, 12, 6.5, 15) + pl(11.5, 15, 16.5, 15), wash: rect(2.5, 3.5, 19, 17, 2) },
  /** A floppy disk: Save. */
  floppy: {
    line: 'M5 3H16L21 8V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z' + pl(7.5, 3, 7.5, 7.5, 14.5, 7.5, 14.5, 3) + pl(7, 21, 7, 14, 17, 14, 17, 21),
    wash: 'M5 3H16L21 8V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3Z',
  },
  /** A folder: Load. */
  folder: {
    line: 'M3 6.5A2 2 0 0 1 5 4.5H9.25L11.25 7H19A2 2 0 0 1 21 9V18A2 2 0 0 1 19 20H5A2 2 0 0 1 3 18Z',
    wash: 'M3 6.5A2 2 0 0 1 5 4.5H9.25L11.25 7H19A2 2 0 0 1 21 9V18A2 2 0 0 1 19 20H5A2 2 0 0 1 3 18Z',
  },
  /** A checklist with a clock: the Automation program, where the scripts run (V22). */
  tasks: {
    line: pl(7.5, 5.5, 15.5, 5.5) + pl(7.5, 10.5, 11, 10.5) + pl(7.5, 15.5, 9.5, 15.5) + circ(16.25, 16.25, 4.75) + pl(16.25, 13.75, 16.25, 16.25, 17.75, 17.5),
    wash: circ(16.25, 16.25, 4.75),
    solid: dots(1.15, 4.25, 5.5, 4.25, 10.5, 4.25, 15.5),
  },
  /** A page of text. */
  page: { line: sheet(4.5, 2.5, 15, 19, 5) + pl(14.5, 2.5, 14.5, 7.5, 19.5, 7.5) + pl(8, 11.5, 16, 11.5) + pl(8, 14.75, 16, 14.75) + pl(8, 18, 12.5, 18), wash: sheet(4.5, 2.5, 15, 19, 5) },
  /** An open book: Help, the Handbook. */
  help: {
    line: 'M12 6.5C10 4.75 7 4.25 3 4.75V18.75C7 18.25 10 18.75 12 20.25C14 18.75 17 18.25 21 18.75V4.75C17 4.25 14 4.75 12 6.5Z' + pl(12, 6.5, 12, 20.25),
    wash: 'M12 6.5C10 4.75 7 4.25 3 4.75V18.75C7 18.25 10 18.75 12 20.25C14 18.75 17 18.25 21 18.75V4.75C17 4.25 14 4.75 12 6.5Z',
  },
  /** A cog: Settings. */
  gear: { line: COG + circ(12, 12, 3.25), wash: COG + circ(12, 12, 3.25) },
  /** A door frame and an arrow out: Exit to menu. */
  exit: { line: 'M9.5 3.5H5.5A2 2 0 0 0 3.5 5.5V18.5A2 2 0 0 0 5.5 20.5H9.5' + pl(9.5, 12, 20.5, 12) + pl(16.25, 7.75, 20.5, 12, 16.25, 16.25) },

  // ---- Programs and business ----
  /** A game controller. */
  gamepad: { line: rect(2.5, 6.5, 19, 11.5, 5.75) + pl(6, 12.25, 10, 12.25) + pl(8, 10.25, 8, 14.25), wash: rect(2.5, 6.5, 19, 11.5, 5.75), solid: dots(1.2, 15.25, 10.75, 17.25, 13.5) },
  /** A briefcase: clients. */
  briefcase: {
    line: rect(2.5, 7, 19, 13.5, 2) + 'M8.5 7V5A1.5 1.5 0 0 1 10 3.5H14A1.5 1.5 0 0 1 15.5 5V7' + pl(2.5, 12.75, 21.5, 12.75),
    wash: rect(2.5, 7, 19, 13.5, 2),
  },
  /** A flask: Research. */
  flask: {
    line: 'M9.5 3V9L3.8 19Q3.3 21.5 5.8 21.5H18.2Q20.7 21.5 20.2 19L14.5 9V3' + pl(8, 3, 16, 3) + pl(6.4, 14.5, 17.6, 14.5),
    wash: 'M6.4 14.5H17.6L20.2 19Q20.7 21.5 18.2 21.5H5.8Q3.3 21.5 3.8 19Z',
  },
  /** Three linked machines: Network. */
  network: {
    line: rect(9, 2.5, 6, 5, 1.25) + rect(2.5, 16.5, 6, 5, 1.25) + rect(15.5, 16.5, 6, 5, 1.25) + pl(12, 7.5, 12, 12) + pl(5.5, 16.5, 5.5, 12, 18.5, 12, 18.5, 16.5),
    wash: rect(9, 2.5, 6, 5, 1.25) + rect(2.5, 16.5, 6, 5, 1.25) + rect(15.5, 16.5, 6, 5, 1.25),
  },
  /** The Earth: web clients, global. */
  globe: { line: GLOBE + ell(12, 12, 4, 9.5) + pl(2.5, 12, 21.5, 12), wash: GLOBE },
  /** An office block: the Data Hall, the company. */
  building: {
    line: 'M4 21.5V4.5A1.5 1.5 0 0 1 5.5 3H13A1.5 1.5 0 0 1 14.5 4.5V21.5M14.5 9.5H18.5A1.5 1.5 0 0 1 20 11V21.5' + pl(2.5, 21.5, 21.5, 21.5) + pl(8, 21.5, 8, 18, 10.5, 18, 10.5, 21.5),
    wash: 'M4 21.5V4.5A1.5 1.5 0 0 1 5.5 3H13A1.5 1.5 0 0 1 14.5 4.5V9.5H18.5A1.5 1.5 0 0 1 20 11V21.5Z',
    solid: rect(6.5, 6, 2, 2, 0.4) + rect(10, 6, 2, 2, 0.4) + rect(6.5, 10, 2, 2, 0.4) + rect(10, 10, 2, 2, 0.4) + rect(6.5, 14, 2, 2, 0.4) + rect(10, 14, 2, 2, 0.4) + rect(16.25, 13, 2, 2, 0.4) + rect(16.25, 16.5, 2, 2, 0.4),
  },
  /** A bank with columns: the Bank, fintech clients. */
  bank: { line: rpoly(0.8, 2.5, 8.5, 12, 3, 21.5, 8.5) + pl(6, 11.5, 6, 17) + pl(10, 11.5, 10, 17) + pl(14, 11.5, 14, 17) + pl(18, 11.5, 18, 17) + pl(3, 20.5, 21, 20.5), wash: rpoly(0.8, 2.5, 8.5, 12, 3, 21.5, 8.5) },
  /** A bar chart: Reports. */
  chart: { line: pl(3.5, 3, 3.5, 20.5, 21, 20.5), solid: rect(6.5, 11, 3, 7, 0.8) + rect(11.5, 5.5, 3, 12.5, 0.8) + rect(16.5, 13.5, 3, 4.5, 0.8) },
  /** An arrow up in a rounded square: Upgrades. */
  upgrade: { line: rect(3, 3, 18, 18, 4.5) + pl(12, 16.5, 12, 7.5) + pl(8, 11.5, 12, 7.5, 16, 11.5), wash: rect(3, 3, 18, 18, 4.5) },
  /** A line going up: growth. */
  trendUp: { line: pl(3, 17, 9, 11, 13, 15, 21, 7) + pl(15.5, 7, 21, 7, 21, 12.5) },
  /** A line going down. */
  trendDown: { line: pl(3, 7, 9, 13, 13, 9, 21, 17) + pl(15.5, 17, 21, 17, 21, 11.5) },
  /** A money bag: margin, the seed money. */
  moneyBag: {
    line:
      'M9 7.5C4.5 10 3.5 14 4 17C4.5 20 7 21 12 21C17 21 19.5 20 20 17C20.5 14 19.5 10 15 7.5Z' +
      'M9.5 7.5L8 3.5H16L14.5 7.5' +
      'M14 12.2C13.6 11.4 12.9 11 12 11C10.9 11 10.1 11.6 10.1 12.5C10.1 14.4 14 13.6 14 15.6C14 16.5 13.2 17.1 12 17.1C11 17.1 10.3 16.7 9.9 16' +
      pl(12, 9.75, 12, 11) +
      pl(12, 17.1, 12, 18.4),
    wash: 'M9 7.5C4.5 10 3.5 14 4 17C4.5 20 7 21 12 21C17 21 19.5 20 20 17C20.5 14 19.5 10 15 7.5Z',
  },
  /** A banknote. */
  cash: { line: rect(2.5, 6, 19, 12, 2) + circ(12, 12, 2.75), wash: rect(2.5, 6, 19, 12, 2), solid: dots(1, 6, 12, 18, 12) },
  /** Two people: staff, the community. */
  people: {
    line: circ(9, 8, 3.5) + 'M2.5 20.5V19A4.5 4.5 0 0 1 7 14.5H11A4.5 4.5 0 0 1 15.5 19V20.5' + circ(16.5, 7.5, 2.75) + 'M17 14.5H17.5A4 4 0 0 1 21.5 18.5V20.5',
    wash: circ(9, 8, 3.5) + 'M2.5 20.5V19A4.5 4.5 0 0 1 7 14.5H11A4.5 4.5 0 0 1 15.5 19V20.5Z',
  },
  /** A newspaper. */
  news: {
    line: rect(3, 3.5, 18, 17, 2) + pl(14, 7, 18, 7) + pl(14, 10.5, 18, 10.5) + pl(6, 14, 18, 14) + pl(6, 17.25, 15, 17.25),
    wash: rect(3, 3.5, 18, 17, 2),
    solid: rect(6, 6.25, 5.5, 5, 0.8),
  },
  /** A scroll: Founder's Calls, research clients, patents. */
  scroll: {
    line: rect(3.5, 3, 17, 4, 2) + rect(3.5, 17, 17, 4, 2) + pl(5.5, 7, 5.5, 17) + pl(18.5, 7, 18.5, 17) + pl(8.5, 10.5, 15.5, 10.5) + pl(8.5, 13.5, 13.5, 13.5),
    wash: rect(5.5, 7, 13, 10),
  },
  /** A folded map. */
  map: { line: pg(3, 6, 9, 3.5, 15, 6, 21, 3.5, 21, 18, 15, 20.5, 9, 18, 3, 20.5) + pl(9, 3.5, 9, 18) + pl(15, 6, 15, 20.5), wash: pg(9, 3.5, 15, 6, 15, 20.5, 9, 18) },
  /** A box: bulk deals. */
  box: { line: pg(12, 2.5, 20.5, 7, 20.5, 17, 12, 21.5, 3.5, 17, 3.5, 7) + pl(3.5, 7, 12, 11.5, 20.5, 7) + pl(12, 11.5, 12, 21.5) + pl(7.75, 4.75, 16.25, 9.25), wash: pg(12, 2.5, 20.5, 7, 12, 11.5, 3.5, 7) },
  /** A wrapped present. */
  gift: {
    line: rect(3, 7.5, 18, 4.5, 1) + rect(4.5, 12, 15, 9.5, 1) + pl(12, 7.5, 12, 21.5) + 'M12 7.5C10.5 4 7 3.5 7 5.5C7 7 9.5 7.5 12 7.5C14.5 7.5 17 7 17 5.5C17 3.5 13.5 4 12 7.5Z',
    wash: rect(4.5, 12, 15, 9.5, 1),
  },

  // ---- Things ----
  /** A light bulb: the next idea. */
  idea: {
    line: 'M9 16.5V15.5C9 14 5.5 12.6 5.5 9.5A6.5 6.5 0 0 1 18.5 9.5C18.5 12.6 15 14 15 15.5V16.5Z' + pl(9.25, 19, 14.75, 19) + pl(10.25, 21.5, 13.75, 21.5),
    wash: 'M9 16.5V15.5C9 14 5.5 12.6 5.5 9.5A6.5 6.5 0 0 1 18.5 9.5C18.5 12.6 15 14 15 15.5V16.5Z',
  },
  /** A cup: achievements. */
  trophy: {
    line: 'M7 3.5H17V9A5 5 0 0 1 7 9Z' + 'M7 5.5H4V7.5C4 9.5 5.5 11 7.6 11.2M17 5.5H20V7.5C20 9.5 18.5 11 16.4 11.2' + pl(12, 14, 12, 17.5) + 'M8 21Q8 17.5 12 17.5Q16 17.5 16 21Z',
    wash: 'M7 3.5H17V9A5 5 0 0 1 7 9Z',
  },
  /** A medal on its ribbon. */
  medal: { line: pl(7, 2.5, 10.25, 9.5) + pl(17, 2.5, 13.75, 9.5) + circ(12, 15, 6), wash: circ(12, 15, 6), solid: burst(12, 15.3, [3], 1.35, 5) },
  /** A lightning bolt: power. */
  bolt: { line: rpoly(0.6, 13.5, 2.5, 4.5, 13.5, 11.5, 13.5, 10.5, 21.5, 19.5, 10.5, 12.5, 10.5), wash: rpoly(0.6, 13.5, 2.5, 4.5, 13.5, 11.5, 13.5, 10.5, 21.5, 19.5, 10.5, 12.5, 10.5) },
  /** A flame: heat. */
  fire: { line: flame(21.5, 19, 14), wash: flame(21.5, 19, 14) },
  /** A spanner: repairs. */
  wrench: {
    line: turn('M10.5 2.23V7H13.5V2.23A5 5 0 0 1 13.5 11.77V20A1.5 1.5 0 0 1 10.5 20V11.77A5 5 0 0 1 10.5 2.23Z', 45),
    wash: turn('M10.5 2.23V7H13.5V2.23A5 5 0 0 1 13.5 11.77V20A1.5 1.5 0 0 1 10.5 20V11.77A5 5 0 0 1 10.5 2.23Z', 45),
  },
  /** A toolbox: maintenance. */
  toolbox: { line: rect(3, 10, 18, 10.5, 1.5) + pg(4.5, 6.5, 19.5, 6.5, 21, 10, 3, 10) + pl(9, 6.5, 9, 3.75, 15, 3.75, 15, 6.5), wash: rect(3, 10, 18, 10.5, 1.5), solid: rect(10.5, 8.75, 3, 3, 0.6) },
  /** A shield: defence, reliability. */
  shield: { line: 'M12 2.5L20 5.5V11C20 16 16.5 19.5 12 21.5C7.5 19.5 4 16 4 11V5.5Z', wash: 'M12 2.5L20 5.5V11C20 16 16.5 19.5 12 21.5C7.5 19.5 4 16 4 11V5.5Z' },
  /** A snail: slow, a short client. */
  snail: {
    line: 'M10 14.5A1.5 1.5 0 0 1 13 14.5A3 3 0 0 1 7 14.5A4.5 4.5 0 0 1 16 14.5A4.5 4.5 0 0 1 7 14.5' + 'M2.5 20H17.5A3 3 0 0 0 20.5 17V12.5' + pl(20.5, 12.5, 19.25, 9.25) + pl(20.5, 12.5, 21.75, 9.5),
    wash: circ(11.5, 14.5, 4.5),
  },
  /** A heart: happiness, the account manager. */
  heart: { line: 'M12 20.5C12 20.5 3 15 3 8.75A4.75 4.75 0 0 1 12 6.5A4.75 4.75 0 0 1 21 8.75C21 15 12 20.5 12 20.5Z', wash: 'M12 20.5C12 20.5 3 15 3 8.75A4.75 4.75 0 0 1 12 6.5A4.75 4.75 0 0 1 21 8.75C21 15 12 20.5 12 20.5Z' },
  /** A rocket: fast growth, the venture fund. */
  rocket: {
    line: turn('M12 2.5C15 5 15.5 9 15.5 12V16.5H8.5V12C8.5 9 9 5 12 2.5Z' + 'M8.5 12.5L6 15V18.5L8.5 16.5M15.5 12.5L18 15V18.5L15.5 16.5' + circ(12, 9.5, 1.75) + pl(10.5, 19, 12, 21.5, 13.5, 19), 45),
    wash: turn('M12 2.5C15 5 15.5 9 15.5 12V16.5H8.5V12C8.5 9 9 5 12 2.5Z', 45),
  },
  /** A hammer: building, the prefab perk. */
  hammer: { line: turn(rect(10.75, 8, 2.5, 12.5, 1.25) + rect(6.5, 3.5, 11, 4.5, 1.25), -45, 12, 12, 1.2, 1.2), wash: turn(rect(6.5, 3.5, 11, 4.5, 1.25), -45, 12, 12, 1.2, 1.2) },
  /** A party popper and confetti: events. */
  party: {
    line: rpoly(0.6, 3, 21, 7.5, 9.5, 14.5, 16.5) + 'M11.5 12.5Q14 8 18.5 7.5' + pl(14.5, 2.5, 13.5, 5) + pl(19, 13, 21.5, 12),
    wash: rpoly(0.6, 3, 21, 7.5, 9.5, 14.5, 16.5),
    solid: dots(1.1, 18, 3.5, 20.75, 7.5, 9.5, 4),
  },
  /** A megaphone: marketing. */
  megaphone: {
    line: rpoly(0.7, 3.5, 9.5, 7.5, 9.5, 16.5, 4.5, 16.5, 19.5, 7.5, 14.5, 3.5, 14.5) + pl(7.5, 14.5, 9, 20, 11.5, 20, 10.5, 16) + arc(16.5, 12, 4, 50, 130),
    wash: rpoly(0.7, 3.5, 9.5, 7.5, 9.5, 16.5, 4.5, 16.5, 19.5, 7.5, 14.5, 3.5, 14.5),
  },
  /** A clapperboard: streaming clients. */
  clapper: {
    line: rect(3, 10, 18, 11, 1.5) + pl(3, 13.5, 21, 13.5) + pl(8.5, 10, 7, 13.5) + pl(13.5, 10, 12, 13.5) + pl(18.5, 10, 17, 13.5) + turn(rect(3, 6.25, 18, 3.75, 0.75) + pl(8.5, 6.25, 7, 10) + pl(13.5, 6.25, 12, 10) + pl(18.5, 6.25, 17, 10), -14, 3, 10),
    wash: rect(3, 13.5, 18, 7.5),
  },
  /** A striped tent: a showcase. */
  tent: { line: rpoly(0.6, 3.5, 11, 12, 3.5, 20.5, 11) + pl(4.75, 11, 4.75, 20.5, 19.25, 20.5, 19.25, 11) + pl(12, 3.5, 9.5, 11) + pl(12, 3.5, 14.5, 11) + 'M10 20.5V16.5A2 2 0 0 1 14 16.5V20.5', wash: rpoly(0.6, 3.5, 11, 12, 3.5, 20.5, 11) },
  /** A star: quality, the brand. */
  star: { line: rpolyStar(), wash: rpolyStar() },
  /** A thermometer: heat. */
  thermo: {
    line: 'M10 13.25V4.5A2 2 0 0 1 14 4.5V13.25A4 4 0 1 1 10 13.25Z',
    wash: 'M10 13.25V4.5A2 2 0 0 1 14 4.5V13.25A4 4 0 1 1 10 13.25Z',
    solid: rect(11.2, 8, 1.6, 8.5, 0.8) + circ(12, 16.9, 2.05),
  },
  /** Scissors: cut a cable. */
  scissors: { line: circ(6, 6.5, 3) + circ(6, 17.5, 3) + pl(8.3, 15.6, 20.5, 5.5) + pl(8.3, 8.4, 20.5, 18.5), wash: circ(6, 6.5, 3) + circ(6, 17.5, 3) },
  /** A stopwatch: time, the scheduler. */
  stopwatch: { line: circ(12, 13.5, 8) + pl(10, 2.5, 14, 2.5) + pl(12, 2.5, 12, 5.5) + pl(12, 13.5, 12, 9.25) + pl(18.25, 6.25, 19.75, 4.75), wash: circ(12, 13.5, 8), solid: circ(12, 13.5, 1.2) },
  /** A die: luck. */
  dice: { line: rect(3.5, 3.5, 17, 17, 3.5), wash: rect(3.5, 3.5, 17, 17, 3.5), solid: dots(1.45, 8, 8, 16, 8, 12, 12, 8, 16, 16, 16) },
  /** A target: goals. */
  target: { line: circ(12, 12, 9.5) + circ(12, 12, 5.75), wash: circ(12, 12, 9.5) + circ(12, 12, 5.75), solid: circ(12, 12, 2.25) },
  /** A burst: a failure, an attack. */
  boom: { line: burst(12, 12, [9.8, 8.4, 9.6, 8, 9.9, 8.6, 9.5, 8.2], 4.9, 8, 8), wash: burst(12, 12, [9.8, 8.4, 9.6, 8, 9.9, 8.6, 9.5, 8.2], 4.9, 8, 8) },
  /** A robot: scripts, Autonomy, AI clients. */
  robot: {
    line: rect(4, 7.5, 16, 12.5, 3.5) + pl(12, 7.5, 12, 4.5) + pl(2.5, 12, 2.5, 15.5) + pl(21.5, 12, 21.5, 15.5) + pl(9.5, 16.5, 14.5, 16.5),
    wash: rect(4, 7.5, 16, 12.5, 3.5),
    solid: dots(1.55, 9, 12.25, 15, 12.25) + circ(12, 3.25, 1.3),
  },

  // ---- Places, seasons, the rest ----
  /** A house: the Basement, Hometown. */
  house: { line: pl(3, 11, 12, 3.5, 21, 11) + pl(5.5, 9, 5.5, 20.5, 18.5, 20.5, 18.5, 9) + pl(10, 20.5, 10, 15, 14, 15, 14, 20.5), wash: pg(5.5, 9, 12, 3.6, 18.5, 9, 18.5, 20.5, 5.5, 20.5) },
  /** A garage with its roller door: the Garage. */
  door: { line: pl(3, 21, 3, 8.5, 12, 3.5, 21, 8.5, 21, 21) + pl(6.5, 21, 6.5, 11.5, 17.5, 11.5, 17.5, 21) + pl(6.5, 14.5, 17.5, 14.5) + pl(6.5, 17.75, 17.5, 17.75) + pl(2, 21, 22, 21), wash: rect(6.5, 11.5, 11, 9.5) },
  /** City towers: Metro Hub. */
  city: {
    line: 'M3 21V10.5A1 1 0 0 1 4 9.5H7.5V5A1 1 0 0 1 8.5 4H12A1 1 0 0 1 13 5V21M13 12.5H17V9.5A1 1 0 0 1 18 8.5H20A1 1 0 0 1 21 9.5V21' + pl(2, 21, 22, 21),
    wash: 'M3 21V10.5A1 1 0 0 1 4 9.5H7.5V5A1 1 0 0 1 8.5 4H12A1 1 0 0 1 13 5V12.5H17V9.5A1 1 0 0 1 18 8.5H20A1 1 0 0 1 21 9.5V21Z',
    solid: rect(9.5, 7, 1.75, 1.75, 0.3) + rect(9.5, 10.5, 1.75, 1.75, 0.3) + rect(9.5, 14, 1.75, 1.75, 0.3) + rect(4.75, 13, 1.75, 1.75, 0.3) + rect(4.75, 16.5, 1.75, 1.75, 0.3) + rect(18.1, 12, 1.75, 1.75, 0.3) + rect(18.1, 15.5, 1.75, 1.75, 0.3) + rect(14.6, 15.5, 1.75, 1.75, 0.3),
  },
  /** A tower crane: expanding the room. */
  crane: {
    line: pl(6.5, 21, 6.5, 6.5) + pl(2.5, 6.5, 21, 6.5) + pl(2.5, 6.5, 6.5, 2.5, 21, 6.5) + pl(17.5, 6.5, 17.5, 12.5) + pl(3.5, 21, 9.5, 21),
    solid: rect(2.75, 7.5, 2.5, 2.75, 0.5) + rect(15.5, 12.5, 4, 3.5, 0.7),
  },
  /** A beach umbrella: the summer sale. */
  beach: {
    line: turn('M3.5 11.5A8.5 8.5 0 0 1 20.5 11.5Z' + pl(12, 11.5, 12, 21), -16, 12, 21) + pl(3, 21, 21, 21),
    wash: turn('M3.5 11.5A8.5 8.5 0 0 1 20.5 11.5Z', -16, 12, 21),
  },
  /** An umbrella: insurance. */
  umbrella: {
    line: 'M2.5 12A9.5 9.5 0 0 1 21.5 12A3.17 3.17 0 0 0 15.17 12A3.17 3.17 0 0 0 8.83 12A3.17 3.17 0 0 0 2.5 12Z' + 'M12 12V19A1.75 1.75 0 0 1 8.5 19',
    wash: 'M2.5 12A9.5 9.5 0 0 1 21.5 12A3.17 3.17 0 0 0 15.17 12A3.17 3.17 0 0 0 8.83 12A3.17 3.17 0 0 0 2.5 12Z',
  },
  /** A car. */
  car: {
    line: 'M5.25 16.5H3V13.5Q3 12.25 4.25 12.1L7.5 11.5L9.5 8.5H15L17.5 11.5L19.75 12Q21 12.3 21 13.5V16.5H18.75M14.25 16.5H9.75' + circ(7.5, 16.5, 2.25) + circ(16.5, 16.5, 2.25) + pl(12.25, 8.5, 12.25, 11.5),
    wash: 'M3 16.5V13.5Q3 12.25 4.25 12.1L7.5 11.5L9.5 8.5H15L17.5 11.5L19.75 12Q21 12.3 21 13.5V16.5Z',
  },
  /** A flag: a head start, a goal reached. */
  flag: {
    line: pl(5, 21.5, 5, 3) + 'M5 4C8 2.5 10.5 5.5 13.5 4C16 3 18 3.5 19.5 4V13C18 12.5 16 12 13.5 13C10.5 14.5 8 11.5 5 13Z',
    wash: 'M5 4C8 2.5 10.5 5.5 13.5 4C16 3 18 3.5 19.5 4V13C18 12.5 16 12 13.5 13C10.5 14.5 8 11.5 5 13Z',
  },
  /** A spotted mushroom. */
  mushroom: { line: 'M3 12.5C3 7 7 3.5 12 3.5C17 3.5 21 7 21 12.5Z' + 'M9 12.5V18.5A2 2 0 0 0 11 20.5H13A2 2 0 0 0 15 18.5V12.5', wash: 'M3 12.5C3 7 7 3.5 12 3.5C17 3.5 21 7 21 12.5Z', solid: dots(1.35, 8.5, 8.5, 15, 8, 12, 5.75) },
  /** A sword. */
  sword: { line: turn('M12 2.5L13.75 4.5V15H10.25V4.5Z' + pl(7.5, 15, 16.5, 15) + pl(12, 15, 12, 19.5) + circ(12, 20.75, 1.25), 45), wash: turn('M12 2.5L13.75 4.5V15H10.25V4.5Z', 45) },
  /** A jigsaw piece: partners. */
  puzzle: { line: 'M3.5 6.5H8A2.75 2.75 0 1 1 13 6.5H17.5V11A2.75 2.75 0 1 1 17.5 16V20.5H3.5Z', wash: 'M3.5 6.5H8A2.75 2.75 0 1 1 13 6.5H17.5V11A2.75 2.75 0 1 1 17.5 16V20.5H3.5Z' },
  /** A parachute: the golden parachute. */
  parachute: {
    line: 'M3 11A9 8 0 0 1 21 11A3 2 0 0 1 15 11A3 2 0 0 1 9 11A3 2 0 0 1 3 11Z' + pl(3, 11, 11, 18.5) + pl(9, 11, 11.5, 18.5) + pl(15, 11, 12.5, 18.5) + pl(21, 11, 13, 18.5),
    wash: 'M3 11A9 8 0 0 1 21 11A3 2 0 0 1 15 11A3 2 0 0 1 9 11A3 2 0 0 1 3 11Z',
    solid: rect(10, 18.25, 4, 3.25, 0.7),
  },
  /** A painter's palette: craft. */
  palette: {
    line: 'M12 3C6.5 3 2.5 7 2.5 12C2.5 17 6.5 21 11.5 21C13 21 13.5 20 13.5 19C13.5 17.75 12.5 17.25 12.5 16C12.5 14.75 13.5 14 15 14H17C19.5 14 21.5 12 21.5 9.5C21.5 5.75 17.25 3 12 3Z',
    wash: 'M12 3C6.5 3 2.5 7 2.5 12C2.5 17 6.5 21 11.5 21C13 21 13.5 20 13.5 19C13.5 17.75 12.5 17.25 12.5 16C12.5 14.75 13.5 14 15 14H17C19.5 14 21.5 12 21.5 9.5C21.5 5.75 17.25 3 12 3Z',
    solid: dots(1.4, 7, 12, 8.75, 7.5, 13.25, 6.25, 17.5, 8.5),
  },
  /** A flower: spring. */
  flower: { line: flowerHead() + circ(12, 9.5, 1.9) + pl(12, 12.4, 12, 21.5) + 'M12 18.5C13.5 16 16.5 15.5 18.5 16.5C17.5 18.75 14.5 19.5 12 18.5Z', wash: flowerHead() },
  /** The sun: summer, the Desert. */
  sun: { line: circ(12, 12, 4.25) + sunRays(), wash: circ(12, 12, 4.25) },
  /** A leaf: autumn. */
  leaf: { line: 'M5 19C3.5 11 9 4.5 20 4C20 15 13 20.5 5 19Z' + pl(5, 19, 14.5, 9.5) + pl(5, 19, 3, 21), wash: 'M5 19C3.5 11 9 4.5 20 4C20 15 13 20.5 5 19Z' },
  /** A snowflake: winter, the Nordic site, cooling. */
  snow: { line: snowflake(12, 12, 9.5) },
  /** A decorated tree: the winter holidays. */
  xmas: {
    line: 'M12 2.5L6.75 8.75H9.5L5 14.5H8L3.5 19H20.5L16 14.5H19L14.5 8.75H17.25Z' + pl(10.5, 19, 10.5, 21.5, 13.5, 21.5, 13.5, 19),
    wash: 'M12 2.5L6.75 8.75H9.5L5 14.5H8L3.5 19H20.5L16 14.5H19L14.5 8.75H17.25Z',
    solid: dots(1.05, 10.5, 11.75, 14, 15.5, 9, 16.5),
  },
  /** A round tree: green energy, growing. */
  oak: { line: 'M8.5 15A4.5 4.5 0 0 1 7.06 6.24A5 5 0 0 1 16.94 6.24A4.5 4.5 0 0 1 15.5 15Z' + pl(12, 15, 12, 21.5) + pl(12, 18, 9.75, 15.75) + pl(8.5, 21.5, 15.5, 21.5), wash: 'M8.5 15A4.5 4.5 0 0 1 7.06 6.24A5 5 0 0 1 16.94 6.24A4.5 4.5 0 0 1 15.5 15Z' },
  /** Bricks: walls. */
  brick: { line: rect(3, 4.5, 18, 15, 1.5) + pl(3, 9.5, 21, 9.5) + pl(3, 14.5, 21, 14.5) + pl(12, 4.5, 12, 9.5) + pl(7.5, 9.5, 7.5, 14.5) + pl(16.5, 9.5, 16.5, 14.5) + pl(12, 14.5, 12, 19.5), wash: rect(3, 4.5, 18, 15, 1.5) },

  // ---- The machines ----
  /** A box fan. */
  boxFan: { line: rect(3, 3, 18, 18, 3.5) + circ(12, 12, 6.5) + blade(12, 12, 5.25, 20) + blade(12, 12, 5.25, 140) + blade(12, 12, 5.25, 260), wash: circ(12, 12, 6.5) },
  /** A wall of four fans. */
  fanWall: { line: rect(2.5, 2.5, 19, 19, 3) + circ(7.75, 7.75, 3.25) + circ(16.25, 7.75, 3.25) + circ(7.75, 16.25, 3.25) + circ(16.25, 16.25, 3.25), wash: rect(2.5, 2.5, 19, 19, 3), solid: dots(1, 7.75, 7.75, 16.25, 7.75, 7.75, 16.25, 16.25, 16.25) },
  /** A computer-room air conditioner (CRAC). */
  crac: { line: rect(4.5, 2.5, 15, 19, 2) + circ(12, 8.25, 3.5) + pl(8, 14.5, 16, 14.5) + pl(8, 17.5, 16, 17.5), wash: rect(4.5, 2.5, 15, 19, 2), solid: circ(12, 8.25, 1.1) },
  /** An ice cube: the chiller. */
  ice: { line: turn(rect(4, 4, 16, 16, 4) + 'M7.5 11.5V9.5A2 2 0 0 1 9.5 7.5H11.5', -12), wash: turn(rect(4, 4, 16, 16, 4), -12) },
  /** A power strip (PDU). */
  pdu: { line: rect(2.5, 8, 19, 8, 2) + circ(7, 12, 1.9) + circ(12, 12, 1.9) + circ(17, 12, 1.9), wash: rect(2.5, 8, 19, 8, 2) },
  /** A factory: industry. */
  factory: {
    line: 'M3 21.5V10.5L8 7.5V10.5L13 7.5V10.5H16V3.5A0.5 0.5 0 0 1 16.5 3H19A0.5 0.5 0 0 1 19.5 3.5V21.5Z',
    wash: 'M3 21.5V10.5L8 7.5V10.5L13 7.5V10.5H16V3.5A0.5 0.5 0 0 1 16.5 3H19A0.5 0.5 0 0 1 19.5 3.5V21.5Z',
    solid: rect(5.5, 14, 2.25, 2.25, 0.4) + rect(9.25, 14, 2.25, 2.25, 0.4) + rect(13, 14, 2.25, 2.25, 0.4),
  },
  /** An uninterruptible power supply. */
  ups: { line: rect(5, 2.5, 14, 19, 2) + rect(8, 5.5, 8, 4, 0.75), wash: rect(5, 2.5, 14, 19, 2), solid: rpoly(0.3, 12.75, 11.5, 9, 16.5, 11.75, 16.5, 11.25, 19.75, 15, 14.75, 12.25, 14.75) },
  /** A battery: Battery Banks. */
  battery: { line: rect(2.5, 7, 17, 10, 2) + pl(21.5, 10.5, 21.5, 13.5), solid: rect(5, 9.5, 3, 5, 0.6) + rect(9, 9.5, 3, 5, 0.6) + rect(13, 9.5, 3, 5, 0.6) },
  /** A brick wall on fire: the firewall. */
  firewall: {
    line: rect(3, 13, 18, 8.5, 1) + pl(3, 17.25, 21, 17.25) + pl(9, 13, 9, 17.25) + pl(15, 13, 15, 17.25) + pl(6, 17.25, 6, 21.5) + pl(12, 17.25, 12, 21.5) + pl(18, 17.25, 18, 21.5) + flame(11, 9, 9),
    wash: flame(11, 9, 9),
  },
  /** A plug on its cable: cables. */
  plug: {
    line: pl(9, 2.5, 9, 6.5) + pl(15, 2.5, 15, 6.5) + 'M6.5 6.5H17.5V10.5C17.5 13.5 15 15.5 12 15.5C9 15.5 6.5 13.5 6.5 10.5Z' + 'M12 15.5V18C12 20 13.5 21.5 15.5 21.5H19',
    wash: 'M6.5 6.5H17.5V10.5C17.5 13.5 15 15.5 12 15.5C9 15.5 6.5 13.5 6.5 10.5Z',
  },

  // ---- The speed and sound buttons ----
  /** Pause. */
  pause: { line: '', solid: rect(6, 4.5, 4, 15, 1.25) + rect(14, 4.5, 4, 15, 1.25) },
  /** Play at 1×. */
  play: { line: '', solid: rpoly(1.4, 7, 4.25, 19.75, 12, 7, 19.75) },
  /** Play at 2×. */
  fast: { line: '', solid: rpoly(1.1, 3, 5.5, 12, 12, 3, 18.5) + rpoly(1.1, 12, 5.5, 21, 12, 12, 18.5) },
  /** Play at 4×. */
  faster: { line: '', solid: rpoly(0.9, 1.75, 6.5, 8.75, 12, 1.75, 17.5) + rpoly(0.9, 8.5, 6.5, 15.5, 12, 8.5, 17.5) + rpoly(0.9, 15.25, 6.5, 22.25, 12, 15.25, 17.5) },
  /** The speaker: sound on. */
  speaker: { line: SPEAKER + arc(13, 12, 3.5, 45, 135) + arc(13, 12, 7, 45, 135), wash: SPEAKER },
  /** The speaker with a cross: muted. */
  speakerOff: { line: SPEAKER + pl(16, 9.5, 21, 14.5) + pl(21, 9.5, 16, 14.5), wash: SPEAKER },

  // ---- Messages ----
  /** Information. */
  info: { line: GLOBE + pl(12, 11, 12, 16.5), wash: GLOBE, solid: circ(12, 7.75, 1.3) },
  /** A warning. */
  warning: { line: rpoly(1.6, 12, 3, 21.75, 20, 2.25, 20) + pl(12, 9.25, 12, 13.75), wash: rpoly(1.6, 12, 3, 21.75, 20, 2.25, 20), solid: circ(12, 16.75, 1.25) },
  /** An error. */
  error: { line: GLOBE + pl(9, 9, 15, 15) + pl(15, 9, 9, 15), wash: GLOBE },
  /** A question. */
  question: { line: GLOBE + 'M9.5 9.5A2.5 2.5 0 1 1 13.61 11.42C12.6 12 12 12.6 12 13.75', wash: GLOBE, solid: circ(12, 16.75, 1.25) },
  /** A tick. */
  check: { line: pl(4, 12.5, 9.5, 18, 20, 6.5) },
  /** A cross. */
  cross: { line: pl(6, 6, 18, 18) + pl(18, 6, 6, 18) },
  /** A padlock: still locked. */
  lock: { line: 'M7.5 10.5V7.5A4.5 4.5 0 0 1 16.5 7.5V10.5' + rect(4.5, 10.5, 15, 11, 2) + pl(12, 15.5, 12, 18), wash: rect(4.5, 10.5, 15, 11, 2), solid: circ(12, 15.25, 1.5) },
  /** A pylon: the Substation, the grid. */
  substation: {
    line: pl(5.5, 21.5, 12, 2.5, 18.5, 21.5) + pl(4.5, 7, 19.5, 7) + pl(6, 11.5, 18, 11.5) + pl(8.92, 11.5, 16.62, 16) + pl(15.08, 11.5, 7.38, 16) + pl(7.38, 16, 16.62, 16),
    solid: dots(1, 4.5, 8.75, 19.5, 8.75),
  },
  /** A cut gem: Founder Points. */
  gem: {
    line: rpoly(0.6, 7, 4, 17, 4, 21.5, 9, 12, 21, 2.5, 9) + pl(2.5, 9, 21.5, 9) + pl(7, 4, 9.5, 9, 12, 21) + pl(17, 4, 14.5, 9, 12, 21),
    wash: rpoly(0.6, 7, 4, 17, 4, 21.5, 9, 12, 21, 2.5, 9),
  },
} as const satisfies Record<string, IconDrawing>;

/** The star's five points, centred by eye (its bounding box sits a little low of its middle). */
function rpolyStar(): string {
  return burst(12, 12.9, [9.75], 4.2, 5);
}

/** The flower's five petals: arcs between points on a small circle, one petal up. */
function flowerHead(): string {
  const cx = 12;
  const cy = 9.5;
  const r = 2.75;
  let d = '';
  for (let i = 0; i < 5; i++) {
    const [x0, y0] = at(cx, cy, r, 72 * i - 36);
    const [x1, y1] = at(cx, cy, r, 72 * i + 36);
    d += `${i === 0 ? 'M' : 'L'}${pt(x0, y0)}A${n(r)} ${n(r)} 0 1 1 ${pt(x1, y1)}`;
  }
  return `${d}Z`;
}

/** The sun's eight rays. */
function sunRays(): string {
  let d = '';
  for (let a = 0; a < 360; a += 45) d += pl(...at(12, 12, 7, a), ...at(12, 12, 9.5, a));
  return d;
}

export type IconId = keyof typeof ICONS;
export const ICON_IDS = Object.keys(ICONS) as IconId[];
