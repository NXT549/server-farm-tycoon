'use strict';
// The app icon's art (no dependencies), in the console look (DESIGN §30.4, decision LK2): a slate tile with a
// hairline edge, the rack drawn as the game's own `rack` icon (app/icons/vector.ts), its machines' status lights
// green and one amber, over a soft glow. make-icon.cjs encodes it as PNG and ICO.

const SIZE = 256;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (a, b, t) => a + (b - a) * t;
const lerpC = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// The console's tokens (app/styles/tokens.css).
const BG_TL = hex('#1f2a36'); // --panel-3
const BG_BR = hex('#0b0f14'); // --bg
const EDGE = hex('#2e3a48'); // --line-2
const INK = hex('#e6edf3'); // --text
const BAR = hex('#3d4b5c');
const VENT = hex('#6b7c8f'); // --text-3
const LED = hex('#3fb950'); // --good
const AMBER = hex('#f5a524'); // the Basement's accent
const HALO = hex('#22c3ee'); // the Data Hall's accent

function sdRound(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - (hw - r);
  const qy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
const coverage = (d) => clamp01(0.5 - d);

function over(dst, i, rgb, a) {
  const da = dst[i + 3] / 255;
  const oa = a + da * (1 - a);
  for (let k = 0; k < 3; k++) {
    const o = oa > 0 ? ((rgb[k] / 255) * a + (dst[i + k] / 255) * da * (1 - a)) / oa : 0;
    dst[i + k] = Math.round(o * 255);
  }
  dst[i + 3] = Math.round(oa * 255);
}

function render(size) {
  const s = size / SIZE;
  const buf = new Uint8Array(size * size * 4);
  // The rack's three machines: a bar each, a status light at the left, a vent at the right.
  const bars = [];
  for (let k = 0; k < 3; k++) {
    const cy = 86 + k * 42;
    bars.push({ cx: 128, cy, hw: 38, hh: 13, r: 6, c: BAR });
    bars.push({ cx: 104, cy, hw: 6.5, hh: 6.5, r: 6.5, c: k === 2 ? AMBER : LED, glow: true });
    bars.push({ cx: 146, cy, hw: 14, hh: 3, r: 3, c: VENT });
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dTile = sdRound(x, y, size / 2, size / 2, size / 2, size / 2, 56 * s);
      const cTile = coverage(dTile);
      if (cTile <= 0) continue;
      over(buf, i, lerpC(BG_TL, BG_BR, clamp01((x + y) / (2 * size))), cTile);
      // A hairline just inside the tile's edge.
      over(buf, i, EDGE, coverage(Math.abs(dTile + 2.5 * s) - 1.5 * s) * cTile);
      // The glow under the rack.
      const g = 1 - Math.hypot(x - 128 * s, y - 136 * s) / (112 * s);
      if (g > 0) over(buf, i, HALO, 0.3 * g * g * cTile);
      // The rack: an outline, as the vector icon draws it.
      const dRack = sdRound(x, y, 128 * s, 128 * s, 66 * s, 90 * s, 18 * s);
      over(buf, i, INK, coverage(Math.abs(dRack) - 6 * s) * cTile);
      for (const sh of bars) {
        const d = sdRound(x, y, sh.cx * s, sh.cy * s, sh.hw * s, sh.hh * s, sh.r * s);
        if (sh.glow && d > 0 && d < 12 * s) over(buf, i, sh.c, 0.4 * (1 - d / (12 * s)) * cTile);
        const c = coverage(d);
        if (c > 0) over(buf, i, sh.c, c);
      }
    }
  }
  return Buffer.from(buf);
}

module.exports = { render };
