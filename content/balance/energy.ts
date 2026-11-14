// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.8 time-of-use electricity (DESIGN §22.1, EN1). From tariffFromTier the price follows the hour:
// night (hour < nightUntil) ×nightMult, peak (peakFrom ≤ hour < peakUntil) ×peakMult, ×1 otherwise.
// The day averages about ×1.02, so with no batteries the bill barely moves. Batteries (§22.2) charge
// at night from spare grid capacity and discharge at peak; they change only the bill, never draw.
export const energy = {
  tariffFromTier: 3, // v2.0: the Data Hall's utility contract (DESIGN §25.1)
  nightUntil: 7,
  nightMult: 0.6,
  peakFrom: 17,
  peakUntil: 21,
  peakMult: 1.8,
  battery: { storeWh: 16000, rateW: 4000, efficiency: 0.9 }, // per battery; efficiency applies on the way in. B11 (M39 12,000 Wh, 3,000W, $3,500): one pays back in ~33 days
  // Rooftop Solar (§22.4): output = peak W × sin(π × (hour − sunrise) / (sunset − sunrise)), 0 at night.
  sunrise: 6,
  sunset: 18,
} as const;
