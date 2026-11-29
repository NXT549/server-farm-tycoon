// Part of BALANCE (content/balance/index.ts). v3 "98" Research (V21, DESIGN §27.8.2, decision B17): a second road
// to the tech you learn by doing, and a verb for the waiting: hire, queue, push. Study counts in the tech's own
// units: a tech is learned when exp / need + study / hours ≥ 1 and its era is reached, so doing still teaches.
export const research = {
  /** Research-hours one point of skill makes in an hour (a tick). */
  perSkill: 1,
  /** You: the founder researches from the Basement, at skill 1 and no salary. */
  youSkill: 1,
  /** How many people you can employ, by era (index 0 is the Basement, where you work alone). */
  staffCap: [0, 1, 2, 3, 4, 5],
  /** The board: this many candidates, drawn again every `refreshEvery` ticks once you can hire. */
  candidates: 3,
  refreshEvery: 24,
  skillMin: 1,
  skillMax: 3,
  /** $ an hour by skill (index 0 is skill 1); each candidate's is this × a draw in [1 − jitter, 1 + jitter). */
  salary: [1.5, 3.5, 6],
  salaryJitter: 0.25,
  /** The signing fee, in hours of the salary (half a day's pay). */
  signingHours: 12,
  /** Pull an all-nighter: every researcher's output × mult for `ticks` hours, then a rest of `rest` hours. */
  boost: { mult: 2, ticks: 6, rest: 24 },
  /** Research-hours that teach a tech by research alone. Every tech learned from doing is here (a test holds it). */
  hours: {
    fanWall: 400, pdu: 300, ups: 200, battery: 900, solar: 1200, crac: 900, pro: 1500, substation: 900, blade: 2400, chiller: 2400,
    // The autopilots are Autonomy's gate (3 of them, B16): research helps in Global but can't hand them over on arrival
    // (B17: at 6,000 the bot had all four the day it went global, and reached Autonomy 9 minutes early).
    firewall: 300, autoOps: 60000, autoScale: 60000, autoStudio: 60000, autoLiveOps: 60000,
  },
  /** What each queue holds, in the order the Research program lists it; an idle queue picks from these. */
  queues: {
    hardware: ['fanWall', 'pdu', 'ups', 'battery', 'solar', 'crac', 'pro', 'substation', 'blade', 'chiller'],
    operations: ['firewall', 'autoOps', 'autoScale', 'autoStudio', 'autoLiveOps'],
    finance: ['bookkeeping', 'negotiation', 'creditRating', 'supplierTerms', 'investorRelations'],
  },
  /** Studies only research teaches, each once per company, working through the mods. */
  finance: {
    bookkeeping: { hours: 500, electricityMult: 0.9 }, // the power bill, HQ's and the sites'
    negotiation: { hours: 900, payMult: 1.1 }, // contract pay
    creditRating: { hours: 700, loanMult: 1.25 }, // the bank's largest loan
    supplierTerms: { hours: 1500, priceMult: 0.95 }, // machines and servers
    investorRelations: { hours: 2500, moveMult: 0.9 }, // the era moves
  },
  rngSalt: 0x5f3a,
} as const;
