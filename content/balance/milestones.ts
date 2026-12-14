// Part of BALANCE (content/balance/index.ts). V24 (DESIGN §31.3): owning enough servers of a kind doubles the compute
// of every server of that kind, once for each threshold reached. `every` repeats past the last threshold: blades
// double again at every 100 more. Power and heat don't double: a milestone is compute per watt.
export const milestones = {
  mult: 2,
  kinds: {
    tower: { at: [4, 8], every: 0 },
    basic: { at: [10, 20, 40], every: 0 },
    pro: { at: [10, 25, 50, 100], every: 0 },
    blade: { at: [10, 25, 50, 100, 200], every: 100 },
  },
} as const;
