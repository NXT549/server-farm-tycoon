// Game speed: 0 (paused), 1, 2 or 4 ticks a second. The speed is part of the World so a save resumes
// as it was left; the loop that turns it into ticks is the app's.
import type { CommandOf } from '../types/index';
import type { CommandDef } from './registry';

export const speed: CommandDef<CommandOf<'speed'>> = {
  check: () => null,
  run(g, c) {
    g.world.speed = c.speed;
  },
};
