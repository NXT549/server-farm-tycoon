// Display formatting (rebuild step 7.2). Moved from src/format.ts; pure, so tests use it too.
//
// Big numbers (V24, DESIGN §31.2): below a million, grouped digits as before; from a million, three significant digits
// and a suffix ("$1.23M", "$45.6B"), and past 10^36 scientific notation ("$1.23e39"). Settings › Numbers can ask for
// scientific notation from a million instead (setNumberStyle, called by the app on load and on every change).
import { BALANCE } from '../../content/index';

const HOURS_PER_DAY_DIGITS = 2;

/** Short suffixes or scientific notation from a million (Settings › Numbers). */
export type NumberStyle = 'short' | 'scientific';

let style: NumberStyle = 'short';

/** The style every number is written in from now on. */
export function setNumberStyle(s: NumberStyle): void {
  style = s;
}

export function numberStyle(): NumberStyle {
  return style;
}

/** Below this, numbers keep their grouped digits. */
const BIG_FROM = 1e6;
/** From this, even the short style writes scientific notation: there are no more suffixes. */
const SCIENTIFIC_FROM = 1e36;
/** Each suffix is a thousand times the last: K, M (a million), B (a billion) ... Dc (10^33). */
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'] as const;
const THOUSAND = 1000;
const DIGITS_PER_SUFFIX = 3;
const SIGNIFICANT = 3;
const TENS = 10;
const HUNDREDS = 100;

/** 1 <= x < 1000 to three significant digits: "1.23", "45.6", "789". */
function sig3(x: number): string {
  return x.toFixed(x < TENS ? SIGNIFICANT - 1 : x < HUNDREDS ? SIGNIFICANT - 2 : 0);
}

/** "1.23e39". */
function scientific(abs: number): string {
  return abs.toExponential(SIGNIFICANT - 1).replace('e+', 'e');
}

/** A non-negative number from `from` up: three significant digits and a suffix, or scientific notation. */
function bigText(abs: number, from = BIG_FROM): string {
  if (!Number.isFinite(abs)) return String(abs);
  if (abs >= SCIENTIFIC_FROM || (style === 'scientific' && abs >= from)) return scientific(abs);
  let tier = Math.floor(Math.log10(abs) / DIGITS_PER_SUFFIX);
  let text = sig3(abs / THOUSAND ** tier);
  // 999.6M is written 1.00B, not 1000M.
  if (Number(text) >= THOUSAND) {
    tier += 1;
    text = sig3(abs / THOUSAND ** tier);
  }
  return `${text}${SUFFIXES[tier] ?? ''}`;
}

/** Whether |n| is written short (or scientific) rather than in grouped digits. */
export function isBig(n: number): boolean {
  return Math.abs(n) >= BIG_FROM;
}

/** A number in as few characters as it takes from 10,000 ("12.3K", "4.56M"): the room's floaters and tight labels. */
export function compactNumber(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  return abs < TENS * THOUSAND ? `${sign}${Math.round(abs).toLocaleString('en-US')}` : `${sign}${bigText(abs, TENS * THOUSAND)}`;
}

export function dayOf(tick: number): number {
  return Math.floor(tick / BALANCE.time.ticksPerDay) + 1;
}

export function formatClock(tick: number): string {
  const hour = tick % BALANCE.time.ticksPerDay;
  return `Day ${dayOf(tick)}, ${String(hour).padStart(HOURS_PER_DAY_DIGITS, '0')}:00`;
}

export function formatMoney(n: number, decimals = 0): string {
  const abs = Math.abs(n);
  const text = abs >= BIG_FROM ? bigText(abs) : abs.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${n < 0 ? '-' : ''}$${text}`;
}

/** Money in as few characters as it takes from $10,000 ("$60.8K", "$4.56M"): the slots' add buttons and tight labels. */
export function compactMoney(n: number): string {
  const text = compactNumber(Math.abs(n));
  return `${n < 0 ? '-' : ''}$${text}`;
}

export function formatSignedMoney(n: number, decimals = 2): string {
  return `${n >= 0 ? '+' : ''}${formatMoney(n, decimals)}`;
}

/** A whole number with thousands separators; from a million, short (or scientific). */
export function formatNumber(n: number): string {
  if (Math.abs(n) >= BIG_FROM) return `${n < 0 ? '-' : ''}${bigText(Math.abs(n))}`;
  return Math.round(n).toLocaleString('en-US');
}

/** Thousands separators without rounding first (the legacy `formatNumberPlain`); from a million, short. */
export function formatPlain(n: number): string {
  if (Math.abs(n) >= BIG_FROM) return `${n < 0 ? '-' : ''}${bigText(Math.abs(n))}`;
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
