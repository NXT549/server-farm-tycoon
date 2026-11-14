// DDoS attacks (decisions DD1, DD2), on their own RNG stream. Three parts run in three tick steps:
// the compute step notes how much got through, the timers step ends the attack, the events step
// schedules, warns and starts the next one. Ported from src/sim/ddos.ts.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { addExp } from '../ops/exp';
import type { TickCtx } from '../pipeline';
import { clampRep } from '../queries/contracts';
import { ddosLeak, defenceOf, filteredStrength, publicCompute } from '../queries/ddos';
import { rngInt, rngRange } from '../rng';
import type { Game, GameEvent } from '../types/index';

const D = BALANCE.ddos;

/**
 * Threat intel: rolls the attack's strength now and announces it for `startsAt`. A company's first
 * attack is a probe (decision DD2). Uses the mods of the moment, as the debug trigger calls it too.
 */
export function warnDdos(g: Game, events: GameEvent[], startsAt: number): void {
  const w = g.world;
  const m = derive(g).mods;
  const probe = w.ddos.attacks === 0 ? D.firstMult : 1;
  const strength = Math.max(D.minStrength, Math.round(publicCompute(g, m) * rngRange(w.rng.ddos, D.fracMin, D.fracMax) * probe));
  w.ddos.incoming = { strength, startsAt };
  events.push({ t: 'ddos.warned', strength: Math.round(filteredStrength(strength, m)), defence: Math.round(defenceOf(g)), inTicks: D.warnTicks });
}

/** Compute step: records whether the attack got through and its worst share of public compute. */
export function noteDdos(g: Game, ctx: TickCtx): void {
  const a = g.world.ddos.active;
  if (!a) return;
  const leak = ddosLeak(g, ctx.mods);
  if (leak <= 0) return;
  a.leaked = true;
  const pub = publicCompute(g, ctx.mods);
  a.worst = Math.max(a.worst, pub > 0 ? Math.min(1, leak / pub) : 0);
}

/** Timers step: the attack lasts exactly its duration; a fully absorbed one earns reputation. */
export function stepDdosTimer(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const a = w.ddos.active;
  if (!a) return;
  a.ticksLeft -= 1;
  if (a.ticksLeft > 0) return;
  w.ddos.active = null;
  if (!a.leaked) {
    w.ddos.repelled += 1;
    w.reputation = clampRep(w.reputation + D.repRepelled);
    ctx.events.push({ t: 'ddos.ended', outcome: 'repelled', worst: 0, rep: D.repRepelled });
  } else {
    // Leaked with nothing public running: it hit nothing.
    ctx.events.push({ t: 'ddos.ended', outcome: a.worst <= 0 ? 'missed' : 'leaked', worst: a.worst, rep: 0 });
  }
}

/**
 * Events step: from the DDoS era on, schedule the first attack, warn warnTicks ahead, then start it
 * (tick-count convention). Incoming and active attacks play out even earlier (the debug trigger).
 */
export function stepDdosSchedule(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const dd = w.ddos;
  const elapsed = w.tick + 1;
  if (effectiveEra(w) >= D.fromTier) {
    if (dd.nextAt === 0) dd.nextAt = elapsed + rngInt(w.rng.ddos, D.firstMin, D.firstMax);
    else if (!dd.incoming && elapsed >= dd.nextAt - D.warnTicks) warnDdos(g, ctx.events, dd.nextAt);
  }
  const inc = dd.incoming;
  if (inc && elapsed >= inc.startsAt) {
    dd.incoming = null;
    dd.active = { strength: inc.strength, ticksLeft: rngInt(w.rng.ddos, D.durationMin, D.durationMax), leaked: false, worst: 0 };
    dd.attacks += 1;
    addExp(w, 'attacks', 1); // teaches Firewalls; an era goal
    if (dd.nextAt <= elapsed) dd.nextAt = elapsed + rngInt(w.rng.ddos, D.gapMin, D.gapMax);
    ctx.events.push({ t: 'ddos.started', strength: Math.round(filteredStrength(inc.strength, ctx.mods)), defence: Math.round(defenceOf(g)) });
  }
}
