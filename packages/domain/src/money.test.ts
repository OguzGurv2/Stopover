import { describe, expect, it } from 'vitest';
import { priceStay } from './pricing.js';
import { applyBasisPoints, divideRoundHalfUp, formatMoney, sumCents } from './money.js';
import { createRng } from './random.js';

describe('money helpers', () => {
  it('rounds basis-point products half up', () => {
    expect(applyBasisPoints(1_000, 900)).toBe(90);
    expect(applyBasisPoints(1_005, 1_000)).toBe(101); // 100.5 → 101
    expect(applyBasisPoints(1_004, 1_000)).toBe(100); // 100.4 → 100
    expect(applyBasisPoints(0, 2_100)).toBe(0);
    expect(() => applyBasisPoints(100, 10_001)).toThrow(RangeError);
  });

  it('divides with half-up rounding', () => {
    expect(divideRoundHalfUp(10, 4)).toBe(3); // 2.5 → 3
    expect(divideRoundHalfUp(10, 3)).toBe(3);
    expect(divideRoundHalfUp(11, 3)).toBe(4);
    expect(() => divideRoundHalfUp(10, 0)).toThrow(RangeError);
  });

  it('refuses fractional or negative cents', () => {
    expect(sumCents([100, 250])).toBe(350);
    expect(() => sumCents([100, 0.5])).toThrow(RangeError);
    expect(() => sumCents([-1])).toThrow(RangeError);
  });

  it('formats euros at the edge', () => {
    expect(formatMoney(12_000)).toBe('€120');
    expect(formatMoney(12_050)).toBe('€120.50');
    expect(formatMoney(12_000, { trimZeroCents: false })).toBe('€120.00');
    expect(formatMoney(123_456_789)).toBe('€1,234,567.89');
  });
});

describe('priceStay', () => {
  const nights = [
    { date: '2027-03-12', rateCents: 10_000 },
    { date: '2027-03-13', rateCents: 12_000 },
    { date: '2027-03-14', rateCents: 12_100 },
  ];

  it('produces a full breakdown whose parts add up to the total', () => {
    expect(priceStay({ nightlyRates: nights, cleaningFeeCents: 2_500, taxRateBps: 900 })).toEqual({
      currency: 'EUR',
      nights,
      nightCount: 3,
      roomSubtotalCents: 34_100,
      cleaningFeeCents: 2_500,
      taxRateBps: 900,
      taxesCents: 3_294, // 9 % of 36 600
      totalCents: 39_894,
      averageNightlyRateCents: 11_367, // 34 100 / 3 = 11 366.67
    });
  });

  it('keeps every amount an integer and the identity total = subtotal + fee + tax', () => {
    const rng = createRng('pricing-property');
    for (let run = 0; run < 500; run++) {
      const count = rng.int(1, 30);
      const rates = Array.from({ length: count }, (_, i) => ({
        date: `2027-01-${String(i + 1).padStart(2, '0')}`,
        rateCents: rng.int(1, 100_000),
      }));
      const price = priceStay({
        nightlyRates: rates,
        cleaningFeeCents: rng.int(0, 9_000),
        taxRateBps: rng.int(0, 2_500),
      });
      for (const value of [
        price.roomSubtotalCents,
        price.taxesCents,
        price.totalCents,
        price.averageNightlyRateCents,
      ]) {
        expect(Number.isSafeInteger(value)).toBe(true);
      }
      expect(price.totalCents).toBe(
        price.roomSubtotalCents + price.cleaningFeeCents + price.taxesCents,
      );
    }
  });

  it('rejects empty, gapped or fractional input', () => {
    expect(() => priceStay({ nightlyRates: [], cleaningFeeCents: 0, taxRateBps: 0 })).toThrow(
      RangeError,
    );
    expect(() =>
      priceStay({ nightlyRates: [nights[0]!, nights[2]!], cleaningFeeCents: 0, taxRateBps: 0 }),
    ).toThrow(/consecutive/);
    expect(() =>
      priceStay({
        nightlyRates: [{ date: '2027-03-12', rateCents: 99.5 }],
        cleaningFeeCents: 0,
        taxRateBps: 0,
      }),
    ).toThrow(RangeError);
  });
});
