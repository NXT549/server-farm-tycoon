// Pure display formatting shared by the UI and tests.
import { BALANCE } from './balance';

export function formatClock(tick: number): string {
  const perDay = BALANCE.time.ticksPerDay;
  const day = Math.floor(tick / perDay) + 1;
  const hour = tick % perDay;
  return `Day ${day}, ${String(hour).padStart(2, '0')}:00`;
}

export function dayOf(tick: number): number {
  return Math.floor(tick / BALANCE.time.ticksPerDay) + 1;
}

export function formatMoney(n: number, decimals = 0): string {
  const abs = Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${n < 0 ? '-' : ''}$${abs}`;
}

export function formatSignedMoney(n: number, decimals = 2): string {
  return `${n >= 0 ? '+' : ''}${formatMoney(n, decimals)}`;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
