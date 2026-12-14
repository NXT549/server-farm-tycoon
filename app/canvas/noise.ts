// A stable small hash of two integers (moved from the pixel painter in M119): the room's speckle and worn tiles, the
// effects' noise, the Log's chatter and the Tune-up's blocks. Presentation only, never Math.random (hard rule 2), and
// never changed: the chatter and the Tune-up read it, so its numbers are part of what a company looks like.
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
