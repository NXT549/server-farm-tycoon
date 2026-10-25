// v1.0 the calendar (DESIGN §24.2, decision GS7): seasons, years and holidays, all derived from the
// tick. Pure; nothing is stored.
import { BALANCE } from '../balance';
import { HOLIDAY_IDS, SEASON_IDS, type HolidayId, type Season } from '../state';

const C = BALANCE.calendar;
const DAY = BALANCE.time.ticksPerDay;
export const SEASON_TICKS = C.seasonDays * DAY;
export const YEAR_TICKS = SEASON_IDS.length * SEASON_TICKS;

/** 1 for the first year. */
export function yearOf(tick: number): number {
  return Math.floor(tick / YEAR_TICKS) + 1;
}

export function seasonOf(tick: number): Season {
  return SEASON_IDS[Math.floor((tick % YEAR_TICKS) / SEASON_TICKS)] ?? 'spring';
}

/** 0-based day within the season. */
export function dayOfSeason(tick: number): number {
  return Math.floor((tick % SEASON_TICKS) / DAY);
}

/** First tick of a holiday in a given year. */
export function holidayStart(id: HolidayId, year: number): number {
  const h = C.holidays[id];
  return (year - 1) * YEAR_TICKS + SEASON_IDS.indexOf(h.season as Season) * SEASON_TICKS + h.from * DAY;
}

export function holidayEnd(id: HolidayId, year: number): number {
  return holidayStart(id, year) + C.holidays[id].days * DAY;
}

/** The holiday running at `tick`, if any. */
export function holidayAt(tick: number): HolidayId | null {
  const year = yearOf(tick);
  return HOLIDAY_IDS.find((id) => tick >= holidayStart(id, year) && tick < holidayEnd(id, year)) ?? null;
}

/** The next holiday to start after `tick` (this year's or next year's). */
export function nextHoliday(tick: number): { id: HolidayId; startsAt: number } {
  const year = yearOf(tick);
  const all = [year, year + 1].flatMap((y) => HOLIDAY_IDS.map((id) => ({ id, startsAt: holidayStart(id, y) })));
  const next = all.filter((h) => h.startsAt > tick).sort((a, b) => a.startsAt - b.startsAt)[0];
  return next ?? { id: HOLIDAY_IDS[0] ?? 'summerSale', startsAt: holidayStart(HOLIDAY_IDS[0] ?? 'summerSale', year + 1) };
}
