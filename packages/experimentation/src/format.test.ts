import { describe, expect, it } from 'vitest';
import { formatCount, formatPercent, formatPoints, formatPValue } from './format.js';

describe('formatting', () => {
  it('formats counts, rates and differences the en-GB way with a true minus sign', () => {
    expect(formatCount(10_317)).toBe('10,317');
    expect(formatPercent(0.04213)).toBe('4.21%');
    expect(formatPercent(-0.5, 1, { sign: true })).toBe('−50.0%');
    expect(formatPercent(0.2, 0, { sign: true })).toBe('+20%');
    expect(formatPoints(0.0081)).toBe('+0.81 pp');
    expect(formatPoints(-0.0035)).toBe('−0.35 pp');
    expect(formatPoints(0.00001)).toBe('0.00 pp');
    expect(formatPoints(0.02, 1, { sign: false })).toBe('2.0 pp');
  });

  it('formats p-values without false precision', () => {
    expect(formatPValue(0.00000123)).toBe('< 0.0001');
    expect(formatPValue(0.0057681)).toBe('0.0058');
    expect(formatPValue(0.0774848)).toBe('0.077');
    expect(formatPValue(0.4)).toBe('0.400');
    expect(formatPValue(1)).toBe('1.000');
  });
});
