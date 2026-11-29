import { describe, expect, it } from 'vitest';
import { formatIsoInstant, parseIsoInstant } from './time.js';

describe('ISO instant fast paths', () => {
  it('format exactly like toISOString across days, leap years and millisecond edges', () => {
    const samples = [
      0,
      951_782_400_000, // 2000-02-29T00:00:00.000Z
      1_764_633_599_999, // a day's last millisecond
      1_764_633_600_000,
      4_102_444_800_000, // 2100-01-01
    ];
    let x = 1_700_000_000_123;
    for (let i = 0; i < 5_000; i++) {
      x = (x * 48_271 + 11) % 4_000_000_000_000;
      samples.push(x);
    }
    for (const ms of samples) expect(formatIsoInstant(ms)).toBe(new Date(ms).toISOString());
  });

  it('parse the canonical form exactly and fall back to Date.parse otherwise', () => {
    for (const text of [
      '2026-11-29T06:15:42.123Z',
      '2000-02-29T23:59:59.999Z',
      '2026-11-29T06:15:42Z',
      '2026-11-29T06:15:42.5Z',
      '2026-11-29T07:15:42.000+01:00',
    ]) {
      expect(parseIsoInstant(text)).toBe(Date.parse(text));
    }
    expect(Number.isNaN(parseIsoInstant('not a date'))).toBe(true);
  });
});
