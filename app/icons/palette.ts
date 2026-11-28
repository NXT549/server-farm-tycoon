// The pixel icons' palette (DESIGN §27.3, decision RB-L8): one letter per colour, the 16 VGA colours plus the
// Windows 98 greys and a few warm extras an icon needs (wood, skin, flame). '.' is transparent. Colours are
// presentation, so they live here and not in content/balance (CLAUDE.md rule 3 exempts colours).
export const PALETTE = {
  k: '#000000', // black: outlines
  w: '#ffffff', // white: highlights
  L: '#dfdfdf', // light grey: the bevel's inner highlight
  s: '#c0c0c0', // silver: the face colour
  g: '#808080', // grey: shadows
  G: '#404040', // dark grey
  n: '#000080', // navy
  b: '#0000ff', // blue
  B: '#1084d0', // sky blue: the title bar's end
  i: '#a6caf0', // pale blue
  c: '#00ffff', // cyan
  t: '#008080', // teal: the desktop
  r: '#ff0000', // red
  m: '#800000', // maroon
  y: '#ffff00', // yellow
  q: '#ffffc0', // pale yellow: paper, glass
  o: '#808000', // olive
  e: '#00ff00', // lime: LEDs
  d: '#008000', // green
  p: '#800080', // purple
  f: '#ff00ff', // magenta
  a: '#ff8000', // orange: flame
  h: '#804000', // brown
  z: '#c08040', // tan: wood, cardboard
  u: '#ffc890', // skin
} as const;

export type PaletteKey = keyof typeof PALETTE;

/** The transparent pixel. */
export const CLEAR = '.';
