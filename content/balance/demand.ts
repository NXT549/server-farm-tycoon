// Part of BALANCE (content/balance/index.ts). Demand by hour of day (0–23): a client type's evening multiplier
// applies from eveningFrom, its night one before nightUntil (content/balance/clientTypes.ts).
export const demand = { eveningFrom: 18, nightUntil: 6 } as const;
