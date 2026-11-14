// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 the Course (DESIGN §25.6): what the company optimises for in Autonomy, changeable every
// cooldownDays. Grow: audiences and power use up; Craft: quality at release up, development slower;
// Community: fans grow faster and ratings recover faster, players spend less; Harvest: players spend
// more, games fade faster and fans drift away faster.
export const course = {
  cooldownDays: 2,
  grow: { audience: 1.15, electricity: 1.1 },
  craft: { quality: 8, dev: 0.85 },
  community: { fans: 1.5, recover: 2, pay: 0.9 },
  harvest: { pay: 1.15, fade: 1.5, fanDecay: 2 },
} as const;
