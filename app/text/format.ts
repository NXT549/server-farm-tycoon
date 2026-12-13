// Display formatting (rebuild step 7.2). Moved from src/format.ts; pure, so tests use it too.
import { BALANCE } from '../../content/index';

const HOURS_PER_DAY_DIGITS = 2;

export function dayOf(tick: number): number {
  return Math.floor(tick / BALANCE.time.ticksPerDay) + 1;
}

export function formatClock(tick: number): string {
  const hour = tick % BALANCE.time.ticksPerDay;
  return `Day ${dayOf(tick)}, ${String(hour).padStart(HOURS_PER_DAY_DIGITS, '0')}:00`;
}

export function formatMoney(n: number, decimals = 0): string {
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${n < 0 ? '-' : ''}$${abs}`;
}

export function formatSignedMoney(n: number, decimals = 2): string {
  return `${n >= 0 ? '+' : ''}${formatMoney(n, decimals)}`;
}

/** A whole number with thousands separators. */
export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

/** Thousands separators without rounding first (the legacy `formatNumberPlain`). */
export function formatPlain(n: number): string {
  return n.toLocaleString('en-US');
}

const STAR_MAX = 5;
const STAR_STEP = 20;

/** 0–100 as five stars. */
export function stars(score: number): string {
  const n = Math.max(0, Math.min(STAR_MAX, Math.round(score / STAR_STEP)));
  return '★'.repeat(n) + '☆'.repeat(STAR_MAX - n);
}

/** `s` in the middle of a sentence: its first letter lowercased, unless it begins an acronym ("DDoS attacks", "AI training"). */
export function midSentence(s: string): string {
  return /^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
}
