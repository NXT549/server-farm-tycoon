// Part of BALANCE (content/balance/index.ts). V22 the Course (DESIGN §28.5.1): what the company optimises for in
// Autonomy, changeable every cooldownDays, through the mods. offers multiplies offer sizes, electricity the power
// bill, fees what automation costs an hour, satLoss the satisfaction clients lose when under-served, wear how fast
// servers wear, pay what clients pay.
export const course = {
  cooldownDays: 2,
  growth: { offers: 1.25, electricity: 1.1 },
  efficiency: { electricity: 0.85, fees: 0.8, offers: 0.9 },
  reliability: { satLoss: 0.5, wear: 0.75, pay: 0.95 },
  margin: { pay: 1.15, satLoss: 1.5 },
} as const;
