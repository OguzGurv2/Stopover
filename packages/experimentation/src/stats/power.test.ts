import { describe, expect, it } from 'vitest';
import { SEARCH_CARD_EXPERIMENT } from '../config.js';
import { achievedPower, controlSampleSizeExact, requiredSampleSize } from './power.js';
import { sampleRatioMismatch } from './srm.js';

// Reference values: statsmodels 0.15.0 `samplesize_proportions_2indep_onetail` and
// `power_proportions_2indep` (two-sided), and scipy.stats.chisquare, printed by
// reference/reference_values.py.
describe('requiredSampleSize', () => {
  it.each([
    [0.04, 0.008, 0.05, 0.8, 10_316.173395552989],
    [0.04, 0.002, 0.05, 0.8, 154_303.87219538813],
    [0.1, 0.02, 0.05, 0.9, 5_141.306183038053],
    [0.3, 0.05, 0.01, 0.8, 2_048.220041875315],
  ])('baseline %d, MDE %d, α %d, power %d', (baselineRate, mde, alpha, power, expected) => {
    const input = { baselineRate, minimumDetectableEffect: mde, alpha, power };
    expect(Math.abs(controlSampleSizeExact(input) - expected)).toBeLessThan(1e-6);
    const size = requiredSampleSize(input);
    expect(size.control).toBe(Math.ceil(expected));
    expect(size.treatment).toBe(Math.ceil(expected));
    expect(size.total).toBe(2 * Math.ceil(expected));
  });

  it('handles an unequal split (treatment twice the control)', () => {
    const size = requiredSampleSize({
      baselineRate: 0.04,
      minimumDetectableEffect: 0.008,
      alpha: 0.05,
      power: 0.8,
      ratio: 2,
    });
    // statsmodels: nobs1 (treatment) 15 649.64, nobs2 (control) 7 824.82.
    expect(size).toEqual({ control: 7_825, treatment: 15_650, total: 23_475 });
    // An unequal split needs more participants in total than 2 × 10 317.
    expect(size.total).toBeGreaterThan(20_634);
  });

  it('rejects impossible inputs', () => {
    const ok = { baselineRate: 0.04, minimumDetectableEffect: 0.008, alpha: 0.05, power: 0.8 };
    expect(() => requiredSampleSize({ ...ok, baselineRate: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, baselineRate: 1 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, minimumDetectableEffect: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, minimumDetectableEffect: 0.97 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, alpha: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, power: 1 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, ratio: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...ok, ratio: Number.NaN })).toThrow(RangeError);
  });
});

describe('the search-card plan', () => {
  it('stores the planned sample its baseline, MDE, alpha and power imply', () => {
    const { plan, variants } = SEARCH_CARD_EXPERIMENT;
    const ratio = variants[1]!.weightBps / variants[0]!.weightBps;
    const size = requiredSampleSize({ ...plan, ratio });
    expect(size.control).toBe(plan.sampleSizePerVariant);
    expect(size.treatment).toBe(plan.sampleSizePerVariant);
  });
});

describe('achievedPower', () => {
  const input = { baselineRate: 0.04, minimumDetectableEffect: 0.008, alpha: 0.05 };
  it.each([
    [2_000, 0.23443240726449577],
    [10_317, 0.800032381862565],
    [20_000, 0.9738729694428545],
  ])('with %i per arm', (n, expected) => {
    expect(Math.abs(achievedPower(input, n) - expected)).toBeLessThan(1e-12);
  });

  it('is the planned power at the exact planned size, plus the negligible far tail', () => {
    const exact = controlSampleSizeExact({ ...input, power: 0.8 });
    const power = achievedPower(input, exact);
    expect(power).toBeGreaterThanOrEqual(0.8);
    expect(power - 0.8).toBeLessThan(1e-6);
  });
});

describe('sampleRatioMismatch', () => {
  const arms = (observed: number[], weights: number[]) =>
    observed.map((o, i) => ({ variantKey: `v${i}`, observed: o, weightBps: weights[i]! }));

  it.each([
    [[10_560, 10_440], [5_000, 5_000], 0.6857142857142857, 0.4076259477027807, false],
    [[10_560, 9_900], [5_000, 5_000], 21.29032258064516, 3.947191675036092e-6, true],
    [[5_000, 5_180], [5_000, 5_000], 3.182711198428291, 0.07442115136889128, false],
    [[3_100, 6_900], [3_000, 7_000], 4.761904761904762, 0.029096331741252267, false],
    [[400, 330, 270], [4_000, 3_000, 3_000], 6, 0.04978706836786395, false],
  ])('%j against %j', (observed, weights, chiSquare, pValue, mismatch) => {
    const result = sampleRatioMismatch(arms(observed, weights));
    if (!result.checked) throw new Error(result.reason);
    expect(Math.abs(result.chiSquare - chiSquare)).toBeLessThan(1e-9);
    expect(Math.abs(result.pValue - pValue) / pValue).toBeLessThan(1e-9);
    expect(result.mismatch).toBe(mismatch);
    expect(result.degreesOfFreedom).toBe(observed.length - 1);
  });

  it('does not claim a pass when there are too few participants to check', () => {
    expect(sampleRatioMismatch(arms([0, 0], [5_000, 5_000]))).toEqual({
      checked: false,
      reason: 'no participants yet',
    });
    expect(sampleRatioMismatch(arms([3, 4], [5_000, 5_000]))).toEqual({
      checked: false,
      reason: 'too few participants: a variant expects 3.5, the check needs at least 5',
    });
  });

  it('treats anyone in a zero-weight variant as a mismatch', () => {
    const result = sampleRatioMismatch(arms([100, 100, 3], [5_000, 5_000, 0]));
    expect(result).toMatchObject({ checked: true, mismatch: true, unexpected: 3 });
  });

  it('rejects counts that are not non-negative integers', () => {
    expect(() => sampleRatioMismatch(arms([-1, 4], [5_000, 5_000]))).toThrow(RangeError);
    expect(() => sampleRatioMismatch(arms([1.5, 4], [5_000, 5_000]))).toThrow(RangeError);
  });
});
