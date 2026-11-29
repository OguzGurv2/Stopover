import { describe, expect, it } from 'vitest';
import { chiSquareSurvival, logGamma } from './chi-square.js';
import { normalCdf, normalQuantile, normalSurvival, twoSidedPValue } from './normal.js';

// Reference values: scipy.stats.norm.cdf / .sf / .ppf and scipy.stats.chi2.sf, SciPy 1.18.1,
// printed by reference/reference_values.py.
const CDF: [number, number, number][] = [
  [-8.5, 9.47953482220325e-18, 1],
  [-6, 9.865876450376946e-10, 0.9999999990134123],
  [-3.2, 0.0006871379379158471, 0.9993128620620841],
  [-1.959963984540054, 0.025, 0.975],
  [-1, 0.15865525393145707, 0.8413447460685429],
  [-0.25, 0.4012936743170763, 0.5987063256829237],
  [0, 0.5, 0.5],
  [0.5, 0.6914624612740131, 0.3085375387259869],
  [1.644853626951472, 0.95, 0.05000000000000005],
  [2.5, 0.9937903346742238, 0.006209665325776132],
  [7.5, 0.9999999999999681, 3.1908916729108844e-14],
];

describe('normalCdf and normalSurvival', () => {
  it.each(CDF)('Φ(%d) to 1e-15 absolute and 1e-13 relative in the tails', (x, cdf, sf) => {
    expect(Math.abs(normalCdf(x) - cdf)).toBeLessThan(1e-15);
    expect(Math.abs(normalSurvival(x) - sf)).toBeLessThan(1e-15);
    const tail = Math.min(cdf, sf);
    const ours = x < 0 ? normalCdf(x) : normalSurvival(x);
    if (tail > 0) expect(Math.abs(ours - tail) / tail).toBeLessThan(1e-13);
  });

  it('is 0 / 1 beyond ±37 and rejects NaN', () => {
    expect(normalCdf(-40)).toBe(0);
    expect(normalCdf(40)).toBe(1);
    expect(() => normalCdf(Number.NaN)).toThrow(RangeError);
  });

  it('gives two-sided p-values from z', () => {
    expect(twoSidedPValue(0)).toBe(1);
    expect(twoSidedPValue(1.959963984540054)).toBeCloseTo(0.05, 14);
    expect(twoSidedPValue(-1.959963984540054)).toBeCloseTo(0.05, 14);
  });
});

describe('normalQuantile', () => {
  it.each([
    [1e-12, -7.034483825301131],
    [1e-6, -4.753424308822899],
    [0.001, -3.090232306167813],
    [0.02425, -1.972961051311885],
    [0.025, -1.9599639845400545],
    [0.2, -0.8416212335729142],
    [0.5, 0],
    [0.8, 0.8416212335729143],
    [0.975, 1.959963984540054],
    [0.999, 3.090232306167813],
    [1 - 1e-9, 5.997807019601637],
  ])('Φ⁻¹(%d) to 1e-9', (p, z) => {
    expect(Math.abs(normalQuantile(p) - z)).toBeLessThan(1e-9);
  });

  it('rejects p outside (0, 1)', () => {
    for (const p of [0, 1, -0.1, 1.1, Number.NaN])
      expect(() => normalQuantile(p)).toThrow(RangeError);
  });
});

describe('chiSquareSurvival', () => {
  it.each([
    [0, 1, 1],
    [0.5, 1, 0.47950012218695337],
    [3.841458820694124, 1, 0.04999999999999989],
    [10.83, 1, 0.0009986863791802592],
    [25, 1, 5.733031437583875e-7],
    [60, 1, 9.485737571073857e-15],
    [2, 2, 0.36787944117144245],
    [13.8155, 2, 0.0010000052789960706],
    [7.5, 3, 0.0575584519726364],
    [1.2, 4, 0.8780986177504424],
    [30, 4, 4.894437128029217e-6],
  ])('P(χ²(%d, df %i)) to 1e-10 relative', (x, df, expected) => {
    const ours = chiSquareSurvival(x, df);
    expect(Math.abs(ours - expected) / expected).toBeLessThan(1e-10);
  });

  it('rejects invalid input', () => {
    expect(() => chiSquareSurvival(-1, 1)).toThrow(RangeError);
    expect(() => chiSquareSurvival(1, 0)).toThrow(RangeError);
    expect(() => chiSquareSurvival(1, 1.5)).toThrow(RangeError);
  });

  it('logGamma matches known values', () => {
    expect(logGamma(1)).toBeCloseTo(0, 13);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 13);
    expect(logGamma(10)).toBeCloseTo(Math.log(362_880), 12);
  });
});
