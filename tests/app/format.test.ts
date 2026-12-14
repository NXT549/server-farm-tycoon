// Big numbers (V24, M121, DESIGN §31.2): grouped digits below a million, three significant digits and a suffix from a
// million, scientific notation past 10^36, and Settings › Numbers' scientific style from a million.
import { afterEach, describe, expect, it } from 'vitest';
import { floatText } from '../../app/canvas/layers/fx';
import { compactMoney, compactNumber, formatMoney, formatNumber, formatPlain, isBig, numberStyle, setNumberStyle } from '../../app/text/format';

afterEach(() => setNumberStyle('short'));

describe('big numbers', () => {
  it('keep grouped digits below a million, as before', () => {
    expect(formatMoney(12_345)).toBe('$12,345');
    expect(formatMoney(999_999)).toBe('$999,999');
    expect(formatMoney(12.5, 2)).toBe('$12.50');
    expect(formatNumber(999_999.4)).toBe('999,999');
    expect(formatPlain(1234.5)).toBe('1,234.5');
    expect(isBig(999_999)).toBe(false);
  });

  it('write three significant digits and a suffix from a million', () => {
    expect(formatMoney(1e6)).toBe('$1.00M');
    expect(formatMoney(1_234_567)).toBe('$1.23M');
    expect(formatMoney(45.6e9)).toBe('$45.6B');
    expect(formatMoney(789e12)).toBe('$789T');
    expect(formatNumber(1.5e15)).toBe('1.50Qa');
    expect(formatNumber(2e18)).toBe('2.00Qi');
    expect(formatNumber(3e21)).toBe('3.00Sx');
    expect(formatNumber(4e24)).toBe('4.00Sp');
    expect(formatNumber(5e27)).toBe('5.00Oc');
    expect(formatNumber(6e30)).toBe('6.00No');
    expect(formatNumber(7e33)).toBe('7.00Dc');
    expect(formatPlain(2.5e6)).toBe('2.50M');
    expect(isBig(1e6)).toBe(true);
  });

  it('carry a rounding up to the next suffix, and keep the sign', () => {
    expect(formatMoney(999.6e6)).toBe('$1.00B');
    expect(formatMoney(999_999_999)).toBe('$1.00B');
    expect(formatMoney(-2.5e6)).toBe('-$2.50M');
    expect(formatNumber(-7.77e9)).toBe('-7.77B');
  });

  it('turn to scientific notation past 10^36, all the way to the largest number', () => {
    expect(formatMoney(1.23e39)).toBe('$1.23e39');
    expect(formatNumber(1e36)).toBe('1.00e36');
    expect(formatMoney(Number.MAX_VALUE)).toBe('$1.80e308');
  });

  it('write scientific notation from a million in the scientific style, and nothing else changes', () => {
    setNumberStyle('scientific');
    expect(numberStyle()).toBe('scientific');
    expect(formatMoney(1_230_000)).toBe('$1.23e6');
    expect(formatNumber(4.56e9)).toBe('4.56e9');
    expect(formatMoney(12_345)).toBe('$12,345');
  });

  it('give tight labels and the room floaters a short form from ten thousand', () => {
    expect(compactNumber(9_999)).toBe('9,999');
    expect(compactNumber(12_345)).toBe('12.3K');
    expect(compactNumber(4.56e6)).toBe('4.56M');
    expect(compactMoney(4_760)).toBe('$4,760');
    expect(compactMoney(60_840)).toBe('$60.8K');
    expect(compactMoney(-1.5e9)).toBe('-$1.50B');
    expect(floatText(2.5e6)).toBe('+$2.50M');
    expect(floatText(12_500)).toBe('+$12.5K');
  });
});
