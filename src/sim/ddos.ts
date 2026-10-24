// DDoS attacks and defence (DESIGN §15.2, decision DD1). Attacks are scheduled on their own RNG
// stream, announced `warnTicks` ahead, and scale public compute down while they leak. Pure.
import { BALANCE } from '../balance';
import { rngInt, rngRange } from '../rng';
import { PUBLIC_JOBS, type GameState, type SimEvent, type ToastLevel } from '../state';
import { clampRep, jobCompute, rackCompute } from './contracts';
import { effectiveTier, mods, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const D = BALANCE.ddos;

/** Online compute of the jobs that face the internet (Contracts, Own Hosting, HFT Trading). */
export function publicCompute(s: GameState, m: Mods = mods(s)): number {
  let total = 0;
  for (const job of PUBLIC_JOBS) total += jobCompute(s, job, m);
  // v0.9: live game clusters face the internet too (DESIGN §23.3).
  for (const e of s.entities) if (e.task?.kind === 'live') total += rackCompute(s, e, m);
  return total;
}

export function firewallCount(s: GameState): number {
  return s.entities.filter((e) => e.kind === 'firewall').length;
}

/** Attack units absorbed per tick: Firewalls plus DDoS Shield compute. */
export function defenceOf(s: GameState, m: Mods = mods(s)): number {
  return firewallCount(s) * D.firewallAbsorb + jobCompute(s, 'shield', m) * D.shieldPerCompute;
}

/** Strength after Traffic Filtering. */
export function filteredStrength(strength: number, m: Mods): number {
  return strength * m.ddosMult;
}

/** Attack traffic getting past the defence this tick (0 when there is no attack). */
export function ddosLeak(s: GameState, m: Mods = mods(s)): number {
  const a = s.ddos.active;
  return a ? Math.max(0, filteredStrength(a.strength, m) - defenceOf(s, m)) : 0;
}

/** Share of public compute still working this tick (1 = untouched). */
export function ddosFactor(s: GameState, m: Mods = mods(s)): number {
  const leak = ddosLeak(s, m);
  if (leak <= 0) return 1;
  const pub = publicCompute(s, m);
  return pub > 0 ? Math.max(0, 1 - leak / pub) : 1;
}

function log(d: GameState, events: SimEvent[], level: ToastLevel, text: string): void {
  d.events.log.push({ tick: d.tick, text });
  if (d.events.log.length > BALANCE.events.logSize) d.events.log.splice(0, d.events.log.length - BALANCE.events.logSize);
  events.push({ type: 'toast', level, text });
}

/** Threat intel: rolls the attack's strength now and announces it for `startsAt`. A company's first attack is a probe (×firstMult). */
export function warnDdos(d: GameState, events: SimEvent[], startsAt: number): void {
  const m = mods(d);
  const probe = d.ddos.attacks === 0 ? D.firstMult : 1;
  const strength = Math.max(D.minStrength, Math.round(publicCompute(d, m) * rngRange(d.ddos.rng, D.fracMin, D.fracMax) * probe));
  d.ddos.incoming = { strength, startsAt };
  const eff = Math.round(filteredStrength(strength, m));
  const def = Math.round(defenceOf(d, m));
  const level: ToastLevel = def >= eff ? 'info' : 'warn';
  log(d, events, level, `Threat intel: a DDoS attack of ${eff} hits in ${D.warnTicks}h. Your defence: ${def}${def >= eff ? '' : ' (add Firewalls or DDoS Shield racks)'}`);
}

/**
 * Events step (§8 slot): from Tier 2 schedule the first attack, warn `warnTicks` ahead, then start
 * it. Uses the tick-count convention like the event timer. Incoming and active attacks play out
 * even below Tier 2 (the debug trigger).
 */
export function stepDdosSchedule(d: GameState, ctx: TickCtx): void {
  const dd = d.ddos;
  const elapsed = d.tick + 1;
  if (effectiveTier(d) >= D.fromTier) {
    if (dd.nextAt === 0) dd.nextAt = elapsed + rngInt(dd.rng, D.firstMin, D.firstMax);
    else if (!dd.incoming && elapsed >= dd.nextAt - D.warnTicks) warnDdos(d, ctx.events, dd.nextAt);
  }
  const inc = dd.incoming;
  if (inc && elapsed >= inc.startsAt) {
    dd.incoming = null;
    dd.active = { strength: inc.strength, ticksLeft: rngInt(dd.rng, D.durationMin, D.durationMax), leaked: false, worst: 0 };
    dd.attacks += 1;
    if (dd.nextAt <= elapsed) dd.nextAt = elapsed + rngInt(dd.rng, D.gapMin, D.gapMax);
    const eff = Math.round(filteredStrength(inc.strength, ctx.mods));
    const def = Math.round(defenceOf(d, ctx.mods));
    log(d, ctx.events, def >= eff ? 'info' : 'bad', def >= eff ? `DDoS attack (${eff}) underway: your defence (${def}) is holding` : `DDoS attack! ${eff} against your defence of ${def}: public services are slowing down`);
  }
}

/** Compute step: records whether the attack got through and its worst share. */
export function noteDdos(d: GameState, ctx: TickCtx): void {
  const a = d.ddos.active;
  if (!a) return;
  const leak = ddosLeak(d, ctx.mods);
  if (leak <= 0) return;
  a.leaked = true;
  const pub = publicCompute(d, ctx.mods);
  a.worst = Math.max(a.worst, pub > 0 ? Math.min(1, leak / pub) : 0);
}

/** Timers step (T1): the attack lasts exactly its duration; a fully absorbed one earns reputation. */
export function stepDdosTimer(d: GameState, ctx: TickCtx): void {
  const a = d.ddos.active;
  if (!a) return;
  a.ticksLeft -= 1;
  if (a.ticksLeft > 0) return;
  d.ddos.active = null;
  if (!a.leaked) {
    d.ddos.repelled += 1;
    d.reputation = clampRep(d.reputation + D.repRepelled);
    log(d, ctx.events, 'info', `DDoS attack repelled: +${D.repRepelled} rep`);
  } else if (a.worst <= 0) {
    log(d, ctx.events, 'info', 'DDoS attack over. You had no public services running, so it hit nothing');
  } else {
    log(d, ctx.events, 'warn', `DDoS attack over. At its worst it knocked out ${Math.round(a.worst * 100)}% of your public compute`);
  }
}
