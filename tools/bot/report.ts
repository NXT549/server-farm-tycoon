// The balance bot's report (rebuild step 5.1): the same text table and run-1 medians as the legacy
// tools/balance-sim.ts, plus the numbers CI holds a run to (baseline.json). Pure formatting; no game logic.
import { BALANCE, FINANCE_IDS, SCRIPT_IDS, TECH_IDS } from '../../content/index';
import type { BotOptions, Run } from './types';

const B = BALANCE;

const fmt = {
  min: (t?: number) => (t === undefined ? '—' : `${(t / 60).toFixed(1)}m`),
  day: (t?: number) => (t === undefined ? '—' : `D${(t / B.time.ticksPerDay + 1).toFixed(1)}`),
  hr: (t?: number) => (t === undefined ? '—' : `${(t / 3600).toFixed(2)}h`),
};

export function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function header(seeds: number, opts: BotOptions): string {
  return `Balance sim: ${seeds} seeds × ${opts.days} days × up to ${opts.runs} run(s), sell at ${opts.rebirthAt.toLocaleString('en-US')}, ${opts.location}${opts.loans ? ', takes loans' : ''}${opts.noEnergy ? ', no batteries or solar' : ''} (1 tick = 1s at 1×)\n\n` +
    'seed run  served  fan    pdu    $25k    $1M     elec%  upg%   payback  tiers 2–6 (min)            ◆    result';
}

/** One line per company of a seed. */
export function rows(seed: number, runs: Run[]): string[] {
  const out: string[] = [];
  for (const r of runs) {
    const avgRate = r.payPerCompute.length ? r.payPerCompute.reduce((a, b) => a + b, 0) / r.payPerCompute.length : 0;
    const net = avgRate * B.servers.basic.compute - B.servers.basic.watts * B.power.electricityPerW;
    const payback = net > 0 ? Math.round(B.servers.basic.cost / net) : NaN;
    const result =
      r.bankruptAt !== undefined
        ? `BANKRUPT ${fmt.day(r.bankruptAt)}`
        : r.soldAt !== undefined
          ? `sold at ${fmt.min(r.soldAt)}`
          : `ok ($${Math.round(r.endLifetime).toLocaleString('en-US')})`;
    out.push(
      [
        String(seed).padEnd(5),
        String(r.run).padEnd(4),
        fmt.min(r.firstServed).padEnd(7),
        fmt.day(r.firstFan).padEnd(6),
        fmt.day(r.firstPdu).padEnd(6),
        fmt.min(r.at25k).padEnd(7),
        fmt.hr(r.at1M).padEnd(7),
        `${((100 * r.electricity) / Math.max(1, r.gross)).toFixed(1)}%`.padEnd(6),
        `${((100 * r.upgradeSpend) / Math.max(1, r.gross)).toFixed(1)}%`.padEnd(6),
        String(payback).padEnd(8),
        r.tierAt.map((t) => (t / 60).toFixed(0)).join(' / ').padEnd(26),
        String(r.points).padEnd(4),
        result,
      ].join(' '),
    );
  }
  return out;
}

/** The run-1 medians against the targets, and the rebirth lines. */
export function summary(profiles: Run[][], opts: BotOptions): string[] {
  const lines: string[] = [];
  const log = (s: string): void => {
    lines.push(s);
  };
  const firsts = profiles.map((p) => p[0]).filter((r): r is Run => r !== undefined);
  const pick = (rs: Run[], f: (r: Run) => number | undefined) => rs.map(f).filter((x): x is number => x !== undefined);
  log('\nRun 1 medians vs targets (DESIGN §25.12; the bot plays ~1.3–1.5× faster than a person)');
  log(`  first contract served  ${fmt.min(median(pick(firsts, (r) => r.firstServed)))}   (target < 1m)`);
  log(`  first fan              ${fmt.day(median(pick(firsts, (r) => r.firstFan)))}   (target D2–3, spec §13: a Box Fan in the Basement)`);
  log(`  first fan wall         ${fmt.min(median(pick(firsts, (r) => r.firstFanWall)))}   (learned from hot hours, usable from the Garage, BS1)`);
  const afterGarage = (at?: number, r?: Run) => (at === undefined || r?.tierAt[0] === undefined ? undefined : at - r.tierAt[0]);
  log(`  first PDU              ${fmt.min(median(pick(firsts, (r) => r.firstPdu)))}, ${fmt.min(median(pick(firsts, (r) => afterGarage(r.firstPdu, r))))} after the Garage   (target within ~5m of the Garage: PDUs are Garage tech, B15)`);
  const targets = ['8–12m', '30–40m', '55–70m', '75–90m', '110–125m (B16)'];
  for (let i = 0; i < B.progression.eras.length - 1; i++) {
    const at = pick(firsts, (r) => r.tierAt[i]);
    log(`  Era ${i + 2} ${B.progression.eras[i + 1]?.name.padEnd(10)}     ${fmt.min(median(at))}   (target ${targets[i] ?? '—'})  reached by ${at.length}/${firsts.length}`);
  }
  for (const id of TECH_IDS) if (B.tech[id].exp !== 'kit') log(`  tech ${id.padEnd(14)}    ${fmt.min(median(pick(firsts, (r) => r.techAt[id])))}  learned by ${pick(firsts, (r) => r.techAt[id]).length}/${firsts.length}`);
  for (const id of SCRIPT_IDS) log(`  script ${id.padEnd(15)}  ${fmt.min(median(pick(firsts, (r) => r.scripts.learnedAt[id])))}  learned by ${pick(firsts, (r) => r.scripts.learnedAt[id]).length}/${firsts.length}`);
  const handsOff = B.progression.eras.map((_, i) => {
    const share = median(firsts.filter((r) => (r.scripts.chores[i] ?? 0) > 0).map((r) => (100 * (r.scripts.byScripts[i] ?? 0)) / (r.scripts.chores[i] ?? 1)));
    return share === undefined ? '—' : `${share.toFixed(0)}%`;
  });
  log(`  scripts (V22, M105)    hands-off by era ${handsOff.join(' / ')}; ${median(firsts.map((r) => r.scripts.levels))} levels bought for ${median(firsts.map((r) => Math.round(r.scripts.levelSpend)))?.toLocaleString('en-US')}, fees ${median(firsts.map((r) => (100 * r.scripts.fees) / Math.max(1, r.gross)))?.toFixed(1)}% of gross; automation ${median(firsts.map((r) => r.scripts.automationAtEnd))} at the end; lights out ${fmt.min(median(pick(firsts, (r) => r.scripts.lightsOutAt)))} by ${pick(firsts, (r) => r.scripts.lightsOutAt).length}/${firsts.length}`);
  log(`  $1M lifetime           ${fmt.hr(median(pick(firsts, (r) => r.at1M)))}   (target ~1.8–2.2h; a person 2.5–3h)  reached by ${pick(firsts, (r) => r.at1M).length}/${firsts.length}`);
  const toM = firsts.filter((r) => r.at1MShares);
  log(`  electricity share      ${median(toM.map((r) => 100 * (r.at1MShares?.electricity ?? 0)))?.toFixed(1)}% to $1M (sites ${median(toM.map((r) => 100 * (r.at1MShares?.sites ?? 0)))?.toFixed(1)}%), ${median(firsts.map((r) => (100 * r.electricity) / Math.max(1, r.gross)))?.toFixed(1)}% whole run   (target 10–20%)`);
  log(`  growth spend share     ${median(toM.map((r) => 100 * (r.at1MShares?.growth ?? 0)))?.toFixed(1)}% to $1M: upgrades ${median(toM.map((r) => 100 * (r.at1MShares?.upgrades ?? 0)))?.toFixed(1)}%, the rest era moves, sites and research   (target 40–55% to $1M, B8 → B15)`);
  log(`  service spend share    ${median(toM.map((r) => 100 * (r.at1MShares?.service ?? 0)))?.toFixed(1)}% to $1M   (target 2–5%, B9)`);
  log(`  projects (M96, B19)    ${median(firsts.map((r) => r.projectAt.length))}/${Object.keys(B.infra).length} started; the first at ${fmt.min(median(pick(firsts, (r) => r.projectAt[0])))}, the last at ${fmt.min(median(pick(firsts, (r) => r.projectAt.at(-1))))}`);
  log(`  research (M94, B17)    salaries and fees ${median(toM.map((r) => 100 * (r.at1MShares?.research ?? 0)))?.toFixed(1)}% of gross to $1M (in growth); ${median(firsts.map((r) => r.research.hired))} hired, ${median(firsts.map((r) => r.research.staffAtEnd))} at the end; finance studies ${median(firsts.map((r) => r.research.financeDone))}/${FINANCE_IDS.length}; tech research tipped ${median(firsts.map((r) => r.research.byResearch))}; all-nighters ${median(firsts.map((r) => r.research.boosts))}`);
  log(`  worn-out failures      ${median(toM.map((r) => r.at1MShares?.wornFailures ?? 0))} by $1M, ${median(firsts.map((r) => r.wornFailures))} whole run   (target: rare for a player who services)`);
  log(`  mean server wear       ${median(toM.map((r) => r.at1MShares?.meanWear ?? 0))?.toFixed(2)} at $1M`);
  log(`  compute use            ${median(firsts.map((r) => (100 * r.use.used) / Math.max(1, r.use.installed)))?.toFixed(0)}% of installed compute served to clients`);
  log(`  your friend's MMO      hosted at ${fmt.min(median(pick(firsts, (r) => r.anchorHosted)))}, peak ${median(firsts.map((r) => Math.round(r.anchorPeak)))} compute, ${median(firsts.map((r) => (100 * r.anchorGross) / Math.max(1, r.gross)))?.toFixed(1)}% of gross   (DESIGN §28.2.2)`);
  log(`  clients                ${median(firsts.map((r) => r.completed))} completed, ${median(firsts.map((r) => r.renewals))} renewals, ${median(firsts.map((r) => r.moves))} moves, ${median(firsts.map((r) => r.cancelled))} cancelled; short ${median(firsts.map((r) => r.shortHours))}h, nowhere to run ${median(firsts.map((r) => r.strandedHours))}h`);
  log(`  heat failures          ${median(firsts.map((r) => r.heatFailures))} whole run; reputation ${median(firsts.map((r) => Math.round(r.endReputation)))} at the end   (V22: the late room outgrows its cooling, M108)`);
  log(`  first rack expansion   ${fmt.min(median(pick(firsts, (r) => r.firstRackExpand)))}   (only when out of floor; with Blades the bot rarely is)  by ${pick(firsts, (r) => r.firstRackExpand).length}/${firsts.length}`);
  log(`  DDoS repelled          ${median(firsts.map((r) => (100 * r.ddosRepelled) / Math.max(1, r.ddosAttacks)))?.toFixed(0)}% of ${median(firsts.map((r) => r.ddosAttacks))} attacks`);
  const saved = toM.filter((r) => r.energySavedAt1M !== undefined);
  // Solar and batteries only cut HQ's bill, so measure them against HQ's (v2.1).
  log(`  energy saved           ${median(saved.map((r) => (100 * (r.energySavedAt1M ?? 0)) / Math.max(1, (r.electricityAt1M ?? 0) - (r.siteElectricityAt1M ?? 0) + (r.energySavedAt1M ?? 0))))?.toFixed(1)}% of HQ's bill to $1M, ${median(firsts.map((r) => (100 * r.energySaved) / Math.max(1, r.electricity - r.siteElectricity + r.energySaved)))?.toFixed(1)}% whole run; ${median(firsts.map((r) => r.batteries))} batteries, solar level ${median(firsts.map((r) => r.solarLevel))} at the end   (target 15–30%, B11)`);
  if (opts.loans) log(`  loans taken            ${median(firsts.map((r) => r.loans))} per company`);
  log(`  bankruptcies           ${profiles.flat().filter((r) => r.bankruptAt !== undefined).length}/${profiles.flat().length} runs`);

  if (opts.runs > 1) {
    log('\nRebirth');
    const sold = firsts.filter((r) => r.soldAt !== undefined);
    log(`  ◆ from the first sale  ${median(sold.map((r) => r.points)) ?? '—'}   (target 6–10)  sold ${sold.length}/${firsts.length}`);
    for (let k = 2; k <= opts.runs; k++) {
      const pairs = profiles.map((p) => [p[k - 2], p[k - 1]] as const).filter(([a, b]) => a?.tierAt[2] !== undefined && b?.tierAt[2] !== undefined);
      const speedups = pairs.map(([a, b]) => 100 * (1 - b!.tierAt[2]! / a!.tierAt[2]!));
      log(`  run ${k} vs run ${k - 1}: Network era ${median(speedups)?.toFixed(0) ?? '—'}% faster (target 30–40% for run 2), faster on ${speedups.filter((x) => x > 0).length}/${pairs.length} seeds`);
    }
  }
  return lines;
}

/** What CI compares with baseline.json: run-1 medians over the seeds, and the bankruptcy count. */
export interface Metrics {
  seeds: number;
  days: number;
  /** Median tick the first company reached $1M lifetime; null when under half the seeds did. */
  at1M: number | null;
  /** Median share of the gross spent on electricity up to $1M, 0–100. */
  electricityShare: number | null;
  bankruptcies: number;
  reached1M: number;
}

export function metrics(profiles: Run[][], opts: BotOptions): Metrics {
  const firsts = profiles.map((p) => p[0]).filter((r): r is Run => r !== undefined);
  const at = firsts.map((r) => r.at1M).filter((x): x is number => x !== undefined);
  const shares = firsts.filter((r) => r.at1MShares).map((r) => 100 * (r.at1MShares?.electricity ?? 0));
  return {
    seeds: profiles.length,
    days: opts.days,
    at1M: at.length * 2 >= firsts.length ? (median(at) ?? null) : null,
    electricityShare: median(shares) ?? null,
    bankruptcies: profiles.flat().filter((r) => r.bankruptAt !== undefined).length,
    reached1M: at.length,
  };
}

/** Why a run fails the baseline, or [] when it holds. Tolerances: time to $1M ±10 %, no bankruptcy, electricity share ±3 points. */
export const TOLERANCE = { at1M: 0.1, electricityShare: 3 };
export function compare(now: Metrics, base: Metrics): string[] {
  const why: string[] = [];
  if (now.bankruptcies > 0) why.push(`${now.bankruptcies} bankruptcies (must be 0)`);
  if (base.at1M !== null) {
    if (now.at1M === null) why.push('no longer reaches $1M');
    else if (Math.abs(now.at1M - base.at1M) > TOLERANCE.at1M * base.at1M) why.push(`time to $1M ${fmt.hr(now.at1M)} vs baseline ${fmt.hr(base.at1M)} (±10%)`);
  }
  if (base.electricityShare !== null && now.electricityShare !== null && Math.abs(now.electricityShare - base.electricityShare) > TOLERANCE.electricityShare) why.push(`electricity share ${now.electricityShare.toFixed(1)}% vs baseline ${base.electricityShare.toFixed(1)}% (±3 points)`);
  return why;
}
