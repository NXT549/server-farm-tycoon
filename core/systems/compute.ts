// Tick step 4, compute and contracts (spec §6.4). Three parts in a fixed order (decisions T3, TK1):
// contracts are served and paid, then the DDoS note records what got through, then the studio
// develops projects and runs live games.
import type { System } from '../pipeline';
import { stepContracts } from './contracts';
import { noteDdos } from './ddos';
import { stepStudio } from './studio';

export const compute: System = {
  name: 'compute',
  step(g, ctx) {
    stepContracts(g, ctx);
    noteDdos(g, ctx);
    stepStudio(g, ctx);
  },
};
