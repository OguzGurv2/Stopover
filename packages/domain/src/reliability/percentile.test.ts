import { describe, expect, it } from 'vitest';
import { percentile, percentileOfSorted, percentiles } from './percentile.js';

/**
 * Reference values: NumPy 2.5.3, `np.percentile(a, q, method=...)`, printed by
 * packages/domain/reference/percentile_reference.py. nearest-rank = "inverted_cdf",
 * linear = "linear" (NumPy's default).
 */
const QS = [0, 1, 7, 25, 50, 90, 95, 99, 99.9, 100];

const SAMPLES: Record<string, { values: number[]; nearest: number[]; linear: number[] }> = {
  ten: {
    values: [12, 3, 45, 7, 7, 30, 18, 3, 99, 21],
    nearest: [3, 3, 3, 7, 12, 45, 99, 99, 99, 99],
    linear: [3, 3, 3, 7, 15, 50.4, 74.7, 94.14, 98.514, 99],
  },
  latencies: {
    values: [
      212.4, 198.0, 240.7, 1310.2, 205.5, 220.1, 199.9, 260.3, 233.3, 215.0, 208.8, 2501.0, 219.4,
      201.2, 230.0, 225.5, 211.1, 207.7, 245.6, 222.2,
    ],
    nearest: [198, 198, 199.9, 207.7, 219.4, 260.3, 1310.2, 2501, 2501, 2501],
    linear: [198, 198.361, 200.329, 208.525, 219.75, 365.29, 1369.74, 2274.748, 2478.3748, 2501],
  },
  hundred: {
    values: Array.from({ length: 100 }, (_, i) => i + 1),
    // NumPy prints 8 for q = 7: it computes 0.07 * 100 = 7.000000000000001 and rounds up. The
    // nearest-rank definition is rank ceil(7 * 100 / 100) = 7, which is what we return.
    nearest: [1, 1, 7, 25, 50, 90, 95, 99, 100, 100],
    linear: [1, 1.99, 7.93, 25.75, 50.5, 90.1, 95.05, 99.01, 99.901, 100],
  },
  ties: {
    values: [5, 5, 5, 5, 9],
    nearest: [5, 5, 5, 5, 5, 9, 9, 9, 9, 9],
    linear: [5, 5, 5, 5, 5, 7.4, 8.2, 8.84, 8.984, 9],
  },
  two: {
    values: [100, 200],
    nearest: [100, 100, 100, 100, 100, 200, 200, 200, 200, 200],
    linear: [100, 101, 107, 125, 150, 190, 195, 199, 199.9, 200],
  },
};

describe('percentile', () => {
  for (const [name, sample] of Object.entries(SAMPLES)) {
    it(`matches NumPy inverted_cdf (nearest rank) on "${name}"`, () => {
      expect(percentiles(sample.values, QS, 'nearest-rank')).toEqual(sample.nearest);
    });
    it(`matches NumPy linear on "${name}"`, () => {
      const result = percentiles(sample.values, QS, 'linear');
      result.forEach((value, i) => expect(value).toBeCloseTo(sample.linear[i]!, 9));
    });
  }

  it('defaults to nearest rank, which always returns an observed value', () => {
    const values = [212, 198, 241, 1310, 205];
    for (const p of [1, 33.3, 50, 95, 99]) {
      expect(values).toContain(percentile(values, p));
    }
  });

  it('has no percentile for an empty sample', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentiles([], [50, 99], 'linear')).toEqual([null, null]);
  });

  it('returns the only value of a single-element sample for every p', () => {
    for (const p of [0, 50, 99.9, 100]) {
      expect(percentile([42], p)).toBe(42);
      expect(percentile([42], p, 'linear')).toBe(42);
    }
  });

  it('handles ties: rank boundaries fall on the right value', () => {
    // 4 of 5 values are 5, so p80 is 5 and anything above it is 9.
    expect(percentile([9, 5, 5, 5, 5], 80)).toBe(5);
    expect(percentile([9, 5, 5, 5, 5], 80.1)).toBe(9);
  });

  it('does not mutate the input and sorts numerically, not as strings', () => {
    const values = [100, 9, 20];
    expect(percentile(values, 50)).toBe(20);
    expect(values).toEqual([100, 9, 20]);
  });

  it('rejects out-of-range percentiles and non-finite values', () => {
    expect(() => percentile([1], -1)).toThrow(RangeError);
    expect(() => percentile([1], 100.5)).toThrow(RangeError);
    expect(() => percentile([1, Number.NaN], 50)).toThrow(RangeError);
    expect(() => percentile([1, Number.POSITIVE_INFINITY], 50)).toThrow(RangeError);
  });

  it('works on an already sorted typed array', () => {
    expect(percentileOfSorted(Float64Array.from([1, 2, 3, 4]), 50)).toBe(2);
    expect(percentileOfSorted(Float64Array.from([1, 2, 3, 4]), 50, 'linear')).toBe(2.5);
  });
});
