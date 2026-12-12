// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v1.0 calendar (DESIGN §24.2, GS7): a year is four seasons of seasonDays days. Holidays start on
// day `from` (0-based) of their season and last `days`; a toast warns warnDays ahead. V22: while one runs, web and
// streaming clients need holidayMult × their compute (DESIGN §28.2.4).
export const calendar = {
  holidayMult: 1.3,
  seasonDays: 12,
  holidays: {
    summerSale: { season: 'summer', from: 8, days: 3 },
    winterHolidays: { season: 'winter', from: 8, days: 3 },
  },
  warnDays: 2,
} as const;
