// Tick step 4, compute and contracts (spec §6.4). Three parts in a fixed order (decisions T3, TK1, TK3):
// clients are served at their hosts and paid (the anchor grows or shrinks, happy endings post renewals), then
// the DDoS note records what got through, then the holiday notices (they ran first in the retired studio's part).
import type { System } from '../pipeline';
import { stepContracts, stepHolidays } from './contracts';
import { noteDdos } from './ddos';

export const compute: System = {
  name: 'compute',
  step(g, ctx) {
    stepContracts(g, ctx);
    noteDdos(g, ctx);
    stepHolidays(g, ctx);
  },
};
