// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 which holder takes which server (DESIGN §25.4): towers go on shelves, rack servers in racks.
export const holders = { tower: 'shelf', basic: 'rack', pro: 'rack', blade: 'rack' } as const;
