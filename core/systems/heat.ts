// Tick step 2, heat (spec §6.2). Each tile moves part of the way toward its target temperature
// (ambient + uncooled heat × mult, decision H1), then diffuses with its neighbours from a copy so the
// update order doesn't matter; walls are adiabatic (H2). Server-hours on hot tiles are experience.
// Ported from src/sim/heat.ts (stepHeat).
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { addExp } from '../ops/exp';
import type { System } from '../pipeline';
import { coolingGrid, heatGrid, tempAt } from '../queries/heat';

const H = BALANCE.heat;

export const heat: System = {
  name: 'heat',
  step(g, ctx) {
    const w = g.world;
    const { cols, rows } = w.room;
    const produced = heatGrid(g, ctx.mods);
    const cooled = coolingGrid(g, ctx.mods);
    const approached = w.room.temps.map((t, i) => {
      const target = ctx.mods.ambient + Math.max(0, (produced[i] ?? 0) - (cooled[i] ?? 0)) * H.mult;
      return t + H.approach * (target - t);
    });
    const at = (i: number): number => approached[i] ?? 0;
    w.room.temps = approached.map((t, i) => {
      const x = i % cols;
      const y = Math.floor(i / cols);
      let sum = 0;
      let n = 0;
      if (x > 0) (sum += at(i - 1)), n++;
      if (x < cols - 1) (sum += at(i + 1)), n++;
      if (y > 0) (sum += at(i - cols)), n++;
      if (y < rows - 1) (sum += at(i + cols)), n++;
      return n ? t + H.diffusion * (sum / n - t) : t;
    });

    // Experience: server-hours on hot tiles teach Fan Walls and CRACs.
    const holders = derive(g).holders;
    let hot = 0;
    for (const e of holders) if (tempAt(w, e) > H.warn) for (const s of e.slots ?? []) if (s?.status === 'online') hot++;
    addExp(w, 'hotHours', hot);

    // A throttled warning for any rack tile above critical.
    const critical = holders.find((e) => tempAt(w, e) > H.crit);
    if (critical && w.tick - w.throttle.heat >= H.toastEvery) {
      ctx.events.push({ t: 'heat.critical', rack: critical.id, x: critical.x, y: critical.y });
      w.throttle.heat = w.tick;
    }
  },
};
