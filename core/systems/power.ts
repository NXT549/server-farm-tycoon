// Tick step 1, power (spec §6.1). Draw against capacity; from the Garage on, an overload trips servers
// newest id first and they restart lowest id first, each restart reserving its watts (decision P1).
// Cooling and the UPS never trip (P2). In the Basement an overload with a server drawing blows the
// fuse instead: everything trips and nothing restarts until the countdown in the timers step ends
// (decisions BS1, AU2). Ported from src/sim/power.ts (stepPower).
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { addExp } from '../ops/exp';
import type { System } from '../pipeline';
import { capacityOf, drawOf, serverDraws, serverWatts } from '../queries/power';

const P = BALANCE.power;

export const power: System = {
  name: 'power',
  step(g, ctx) {
    const w = g.world;
    const m = ctx.mods;
    // Statuses change below, but which servers exist does not, so one list serves the whole step.
    const servers = derive(g).servers;
    const capacity = capacityOf(g, m);
    let draw = drawOf(g, m);
    const demanded = draw;
    const overloaded = draw > capacity;

    // Only servers blow the fuse: if what never trips (fans, a UPS) is over the limit on its own,
    // blowing it would trip nothing and fire again every tick, so that falls to the warning below.
    const serverOn = servers.some((p) => serverDraws(p.server));
    if (overloaded && m.fuse && serverOn) {
      for (const { server, rack } of servers) {
        if (!serverDraws(server)) continue;
        draw -= serverWatts(server, rack, m);
        server.status = 'tripped';
        server.timer = 0;
      }
      w.power.fuseTicks = P.fuseTicks;
      ctx.events.push({ t: 'power.fuse' });
    } else if (overloaded) {
      const drawing = servers.filter((p) => serverDraws(p.server)).sort((a, b) => b.server.id - a.server.id);
      for (const { server, rack } of drawing) {
        if (draw <= capacity) break;
        draw -= serverWatts(server, rack, m);
        server.status = 'tripped';
        server.timer = 0;
      }
    }

    // Recovery: lowest id first when its watts fit; the restart reserves power so several servers
    // can't restart into an overload together.
    const tripped = servers.filter((p) => p.server.status === 'tripped').sort((a, b) => a.server.id - b.server.id);
    for (const { server, rack } of tripped) {
      if (w.power.fuseTicks > 0) break; // the fuse is still out
      const watts = serverWatts(server, rack, m);
      if (draw + watts > capacity) continue;
      server.status = 'restarting';
      server.timer = P.restartDelay;
      draw += watts;
    }

    w.power.draw = draw;
    w.power.capacity = capacity;
    w.power.overloaded = overloaded;
    // Hours at the limit teach PDUs and Substations: a careful player learns too (decision TE2).
    if (capacity > 0 && demanded >= P.strainShare * capacity) addExp(w, 'overloads', 1);
    if (overloaded && w.power.fuseTicks <= 0 && w.tick - w.throttle.overload >= P.overloadToastEvery) {
      ctx.events.push({ t: 'power.overload' });
      w.throttle.overload = w.tick;
    }
  },
};
