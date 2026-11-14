// DDoS, read-only (decision DD1): what faces the internet, what defends it, and how much of an
// attack gets through. Ported from src/sim/ddos.ts.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Game } from '../types/index';
import { roleCompute } from './contracts';

const D = BALANCE.ddos;

/** Online compute that faces the internet: contracts and live game clusters. */
export function publicCompute(g: Game, m: Mods = derive(g).mods): number {
  return roleCompute(g, 'contracts', m) + roleCompute(g, 'live', m);
}

export function firewallCount(g: Game): number {
  let n = 0;
  for (const e of derive(g).entities) if (e.kind === 'firewall') n++;
  return n;
}

/** Attack units absorbed per tick by Firewalls. */
export function defenceOf(g: Game): number {
  return firewallCount(g) * D.firewallAbsorb;
}

/** Strength after Traffic Filtering, Hardened Network and the location. */
export function filteredStrength(strength: number, m: Mods): number {
  return strength * m.ddosMult;
}

/** Attack traffic getting past the defence this tick (0 when there is no attack). */
export function ddosLeak(g: Game, m: Mods = derive(g).mods): number {
  const a = g.world.ddos.active;
  return a ? Math.max(0, filteredStrength(a.strength, m) - defenceOf(g)) : 0;
}

/** Share of public compute still working this tick (1 = untouched). */
export function ddosFactor(g: Game, m: Mods = derive(g).mods): number {
  const leak = ddosLeak(g, m);
  if (leak <= 0) return 1;
  const pub = publicCompute(g, m);
  return pub > 0 ? Math.max(0, 1 - leak / pub) : 1;
}
