// Tick step 3, failures (spec §6.3) and wear (decision W1). Each online server on a rack tile above
// critical may fail, rolled on the main stream. Then every online server ages (faster when hot or on
// heavy work; towers faster still) and a worn one may fail, rolled on the wear stream, so the main
// stream's sequence is what it was before wear existed. Ported from src/sim/heat.ts (stepFailures,
// stepWear): racks in id order, slots in order, one roll per server, exactly as before.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import type { System } from '../pipeline';
import { tempAt } from '../queries/heat';
import { wearFailChance, wearRate } from '../queries/wear';
import { rngNext } from '../rng';

const H = BALANCE.heat;
const W = BALANCE.wear;

export const failures: System = {
  name: 'failures',
  step(g, ctx) {
    const w = g.world;
    const holders = derive(g).holders;

    for (const e of holders) {
      if (tempAt(w, e) <= H.crit) continue;
      for (const server of e.slots ?? []) {
        if (server?.status !== 'online') continue;
        if (rngNext(w.rng.main) < H.failChance) {
          server.status = 'failed';
          server.timer = 0;
          ctx.events.push({ t: 'server.failed', rack: e.id, cause: 'heat', x: e.x, y: e.y });
        }
      }
    }

    let worn = 0;
    for (const e of holders) {
      const rate = wearRate(tempAt(w, e), ctx.mods.wearMult);
      for (const server of e.slots ?? []) {
        if (server?.status !== 'online') continue;
        const before = server.wear;
        server.wear = Math.min(1, before + rate * (W.serverMult[server.kind] ?? 1));
        if (before < W.failFrom && server.wear >= W.failFrom) {
          worn++;
          ctx.events.push({ t: 'server.worn', rack: e.id });
        }
        const chance = wearFailChance(server.wear);
        if (chance > 0 && rngNext(w.rng.wear) < chance) {
          server.status = 'failed';
          server.timer = 0;
          w.wear.failures += 1;
          ctx.events.push({ t: 'server.failed', rack: e.id, cause: 'wear', x: e.x, y: e.y });
        }
      }
    }
    if (worn > 0 && w.tick - w.throttle.wear >= W.toastEvery) {
      w.throttle.wear = w.tick;
      ctx.events.push({ t: 'wear.warning', count: worn });
    }
  },
};
