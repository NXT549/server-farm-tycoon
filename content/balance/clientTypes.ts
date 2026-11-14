// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.3 client types (DESIGN §14.3, decision C6). rate multiplies the offer's pay rate; strictness
// multiplies satisfaction loss when under-served (0 = never loses any). weight picks among open types.
export const clientTypes = {
  web:       { tier: 1, weight: 4, rate: 1,    strictness: 1,   needsUps: false },
  streaming: { tier: 2, weight: 2, rate: 1.15, strictness: 1,   needsUps: false },
  research:  { tier: 2, weight: 2, rate: 0.85, strictness: 0,   needsUps: false },
  fintech:   { tier: 3, weight: 2, rate: 1.4,  strictness: 2.5, needsUps: true },
} as const;
