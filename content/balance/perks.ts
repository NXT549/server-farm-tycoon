// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// Founder Perks: next level costs ceil(base × growth^level) ◆. Effects add per level.
export const perks = {
  seed:      { max: 10, base: 1,  growth: 1.5, perLevel: 1500 }, // +$ starting cash
  grid:      { max: 5,  base: 2,  growth: 1.6, perLevel: 300 }, // +W mains
  brand:     { max: 6,  base: 2,  growth: 1.5, perLevel: 5 }, // +starting reputation
  investors: { max: 6,  base: 2,  growth: 1.4, perLevel: 0.25 }, // contract pay +25% (B3)
  fastTrack: { max: 4,  base: 2,  growth: 1.6, perLevel: 0.15 }, // tier goals −15% (B3; max 4 so goals never reach 0)
  bulkDeals: { max: 5,  base: 2,  growth: 1.5, perLevel: 0.1 }, // upgrade prices −10%
  patents:   { max: 1,  base: 15, growth: 1,   perLevel: 1 }, // keep licences into the next company
  office:    { max: 2,  base: 8,  growth: 2,   perLevel: 1 }, // +1 contract slot (can exceed 8)
  // v0.5 Founder Skill Tree nodes (DESIGN §17.2, decision ST1)
  ventureFund:     { max: 5, base: 3,  growth: 1.5, perLevel: 0.1 }, // V22 Automation Fund: script level prices −10% (was game revenue)
  goldenParachute: { max: 3, base: 6,  growth: 1.8, perLevel: 0.1 }, // ◆ from a sale +10%
  greenEnergy:     { max: 5, base: 2,  growth: 1.5, perLevel: 0.04 }, // electricity −4%
  prefab:          { max: 2, base: 4,  growth: 2,   perLevel: 4 }, // +4 starting room columns
  siliconPartners: { max: 3, base: 3,  growth: 1.6, perLevel: 0.15 }, // server parts −15%
  coolingResearch: { max: 4, base: 2,  growth: 1.5, perLevel: 0.05 }, // cooling +5%
  slaGrace:        { max: 4, base: 3,  growth: 1.5, perLevel: 0.15 }, // under-served satisfaction loss −15%
  autoMaint:       { max: 3, base: 3,  growth: 2,   perLevel: 0.15 }, // V22 Runbook. Level 1: a new company has Auto-repair, on; levels 2–3: repairs −15% each
  hardened:        { max: 5, base: 2,  growth: 1.5, perLevel: 0.08 }, // DDoS strength −8%
  insurance:       { max: 3, base: 2,  growth: 1.6, perLevel: 0.15 }, // V22 Change Control: automation fees −15% (was the PR Team)
  headStart:       { max: 1, base: 20, growth: 1,   perLevel: 1 }, // each company starts at Tier 2
} as const;
