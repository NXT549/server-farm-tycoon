// The static layer (rebuild step 9.1; vector since M119, DESIGN §30.5): the floor, the walls and the marks of the
// place, as Path2D in world pixels, built once and kept until the room's size, era or location changes. They are
// filled under the zoom's transform each frame, so a zoom costs nothing and stays sharp. It never reads the clock, so
// it can't change between two frames of the same room.
import { roomArt, type PaintOp, type RoomArt, type RoomShape } from '../art/room';
import type { Ctx2D } from '../frame';

export type { RoomShape };

export const keyOf = (r: RoomShape): string => `${r.cols}x${r.rows}:${r.era}:${r.location}`;

/** Fills and strokes a list of paths under the current transform; `px` is the world pixels in a CSS pixel. */
export function paintOps(c: Ctx2D, ops: readonly PaintOp[], px: number): void {
  for (const op of ops) {
    if (op.fill) {
      c.fillStyle = op.fill;
      c.fill(op.path, op.rule ?? 'nonzero');
    }
    if (op.stroke) {
      c.strokeStyle = op.stroke;
      c.lineWidth = op.hair !== undefined ? op.hair * px : (op.width ?? px);
      c.setLineDash(op.dash ? [...op.dash] : []);
      c.stroke(op.path);
    }
  }
  c.setLineDash([]);
}

/** Keeps the last room's art and builds it again only when the room's shape changes. */
export class StaticLayer {
  private key = '';
  private art: RoomArt | null = null;
  /** How many times it has been built (the perf readout, and a test that it isn't built every frame). */
  paints = 0;

  get(r: RoomShape): RoomArt {
    const k = keyOf(r);
    if (!this.art || k !== this.key) {
      this.art = roomArt(r);
      this.key = k;
      this.paints++;
    }
    return this.art;
  }
}
