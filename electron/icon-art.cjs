'use strict';
// The app icon's art (no dependencies): a dark rounded tile with a server rack whose slots glow
// green, and a gamepad-amber status light. make-icon.cjs encodes it as PNG and ICO.

const SIZE = 256;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const lerp = (a, b, t) => a + (b - a) * t;
const lerpC = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
const clamp01 = (x) => Math.max(0, Math.min(1, x));

const BG_TL = hex('#23324a');
const BG_BR = hex('#0d1117');
const RACK = hex('#3a4556');
const SLOT = hex('#151b24');
const LED = hex('#3ddc84');
const AMBER = hex('#ffb547');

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
  const shapes = [];
  // Rack body, then four server slots, each with a row of LEDs.
  shapes.push({ cx: 128, cy: 128, hw: 64, hh: 92, r: 12, c: RACK });
  for (let k = 0; k < 4; k++) {
    const cy = 64 + k * 42;
    shapes.push({ cx: 128, cy, hw: 50, hh: 15, r: 5, c: SLOT });
    for (let j = 0; j < 3; j++) shapes.push({ cx: 96 + j * 16, cy, hw: 5, hh: 5, r: 5, c: k === 3 && j === 2 ? AMBER : LED, glow: true });
    shapes.push({ cx: 158, cy, hw: 12, hh: 3, r: 2, c: hex('#5b6678') });
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const cTile = coverage(sdRound(x, y, size / 2, size / 2, size / 2, size / 2, 56 * s));
      if (cTile > 0) over(buf, i, lerpC(BG_TL, BG_BR, clamp01((x + y) / (2 * size))), cTile);
      for (const sh of shapes) {
        const d = sdRound(x, y, sh.cx * s, sh.cy * s, sh.hw * s, sh.hh * s, sh.r * s);
        if (sh.glow && d > 0 && d < 10 * s) over(buf, i, sh.c, 0.35 * (1 - d / (10 * s)) * cTile);
        const c = coverage(d);
        if (c > 0) over(buf, i, sh.c, c);
      }
    }
  }
  return Buffer.from(buf);
}

module.exports = { render };
