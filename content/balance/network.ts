// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.9 clusters (DESIGN §23.1, NW1). Cables run under the floor between racks and switches, up to
// maxTiles apart (Chebyshev). A cluster loses perHop of its compute per hop of diameter beyond
// freeHops (rack → switch → rack is 2), capped at maxOverhead.
export const network = {
  cable: { base: 100, perTile: 50, maxTiles: 5 },
  ports: { rack: 2, shelf: 2, netSwitch: 6 },
  perHop: 0.04,
  freeHops: 2,
  maxOverhead: 0.4,
} as const;
