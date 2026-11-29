import { describe, expect, it } from 'vitest';
import type { Estimate, Interval } from './estimate.js';
import {
  criticalValue,
  newcombeDifferenceInterval,
  rate,
  relativeUplift,
  relativeUpliftInterval,
  twoProportionZTest,
  wilsonInterval,
  zTestValidity,
} from './proportions.js';

// Reference values: statsmodels 0.15.0 (`proportion_confint(method='wilson')`,
// `proportions_ztest`, `confint_proportions_2indep(method='newcomb')` and
// `(compare='ratio', method='log')`), printed by reference/reference_values.py.
const TOL = 1e-12;

function value<T>(estimate: Estimate<T>): T {
  if (!estimate.defined) throw new Error(`expected a value, got: ${estimate.reason}`);
  return estimate.value;
}

function expectInterval(estimate: Estimate<Interval>, lower: number, upper: number, tol = TOL) {
  const v = value(estimate);
  expect(Math.abs(v.lower - lower)).toBeLessThan(tol);
  expect(Math.abs(v.upper - upper)).toBeLessThan(tol);
}

describe('wilsonInterval', () => {
  it.each([
    [0, 10, 0, 0.27753279986288926],
    [10, 10, 0.7224672001371106, 1],
    [3, 10, 0.10779126740630104, 0.6032218525388546],
    [1, 1, 0.2065493143772374, 1],
    [412, 10_317, 0.03632387482891415, 0.04388678068049494],
    [0, 250, 0, 0.01513329949544458],
    [250, 250, 0.9848667005045553, 1],
    [50, 1_000, 0.03813026239274881, 0.06531382024425081],
  ])('%i of %i', (x, n, lower, upper) => {
    expectInterval(wilsonInterval(x, n), lower, upper);
  });

  it('is exactly 0 at no successes and exactly 1 at all successes', () => {
    expect(value(wilsonInterval(0, 250)).lower).toBe(0);
    expect(value(wilsonInterval(250, 250)).upper).toBe(1);
  });

  it('is undefined with no participants, and rejects impossible counts', () => {
    expect(wilsonInterval(0, 0)).toEqual({ defined: false, reason: 'no participants' });
    expect(rate(0, 0).defined).toBe(false);
    expect(() => wilsonInterval(5, 4)).toThrow(RangeError);
    expect(() => wilsonInterval(-1, 4)).toThrow(RangeError);
    expect(() => wilsonInterval(1.5, 4)).toThrow(RangeError);
    expect(() => wilsonInterval(Number.NaN, 4)).toThrow(RangeError);
    expect(() => wilsonInterval(1, 4, 1)).toThrow(RangeError);
  });

  it('uses z = 1.959963984540054 at 95 %', () => {
    expect(criticalValue(0.95)).toBeCloseTo(1.959963984540054, 13);
  });
});

// (x_t, n_t, x_c, n_c), z, p, Newcombe lower/upper, relative (Katz log) lower/upper or null.
const CASES: [
  [number, number, number, number],
  number,
  number,
  [number, number],
  [number, number] | null,
][] = [
  [
    [518, 10_440, 440, 10_560],
    2.760680617210132,
    0.005768105358639374,
    [0.002305197880914392, 0.013614551637100486],
    [0.05176830939055277, 0.34822049423400614],
  ],
  [
    [45, 1_000, 30, 1_000],
    1.7654696590094991,
    0.0774848651326447,
    [-0.001786491306577348, 0.03217286283385532],
    [-0.04697218921294155, 1.3608964759819933],
  ],
  [
    [0, 200, 3, 210],
    -1.69652671013541,
    0.0897861762065332,
    [-0.04115210539552375, 0.006780842854296426],
    null,
  ],
  [
    [5, 40, 0, 38],
    2.252852073650959,
    0.024268477570762864,
    [0.009302482415382451, 0.261121198388511],
    null,
  ],
  [
    [120, 120, 118, 120],
    1.4201432049934595,
    0.15556599427132536,
    [-0.016623184773261045, 0.058735962972158995],
    [-0.0064652153701802995, 0.04091532058636149],
  ],
  [
    [12, 1_500, 12, 1_500],
    0,
    1,
    [-0.0068455757539426, 0.0068455757539426],
    [-0.5492961969955052, 1.2187520791565793],
  ],
  [
    [60, 2_000, 40, 1_000],
    -1.4383899044561528,
    0.15032345547866824,
    [-0.025495900638789985, 0.0034531152039728712],
    [-0.4936315294860769, 0.11085115435624959],
  ],
];

describe('comparing two proportions', () => {
  it.each(CASES)('%j', ([xt, nt, xc, nc], z, p, newcombe, ratio) => {
    const t = { successes: xt, trials: nt };
    const c = { successes: xc, trials: nc };
    const test = value(twoProportionZTest(t, c));
    expect(Math.abs(test.z - z)).toBeLessThan(1e-10);
    expect(Math.abs(test.pValue - p)).toBeLessThan(1e-10);
    expectInterval(newcombeDifferenceInterval(t, c), newcombe[0], newcombe[1], 1e-10);
    if (ratio) expectInterval(relativeUpliftInterval(t, c), ratio[0], ratio[1], 1e-10);
  });

  it('says why relative uplift is undefined at a zero control rate (never Infinity or NaN)', () => {
    const t = { successes: 5, trials: 40 };
    const c = { successes: 0, trials: 38 };
    expect(relativeUplift(t, c)).toEqual({
      defined: false,
      reason: 'the control rate is 0, so a relative change has no meaning',
    });
    expect(relativeUpliftInterval(t, c).defined).toBe(false);
    expect(relativeUplift({ successes: 0, trials: 10 }, { successes: 2, trials: 10 })).toEqual({
      defined: true,
      value: -1,
    });
    expect(
      relativeUpliftInterval({ successes: 0, trials: 10 }, { successes: 2, trials: 10 }),
    ).toMatchObject({ defined: false });
  });

  it('says why the z-test is undefined when nobody or everybody converted', () => {
    expect(twoProportionZTest({ successes: 0, trials: 50 }, { successes: 0, trials: 60 })).toEqual({
      defined: false,
      reason: 'no participant converted in either arm',
    });
    expect(
      twoProportionZTest({ successes: 50, trials: 50 }, { successes: 60, trials: 60 }),
    ).toEqual({ defined: false, reason: 'every participant converted in both arms' });
    expect(
      twoProportionZTest({ successes: 0, trials: 0 }, { successes: 1, trials: 10 }),
    ).toMatchObject({ defined: false });
    // Newcombe still gives an interval at 0/0 conversions: it is just centred on zero.
    const both0 = value(
      newcombeDifferenceInterval({ successes: 0, trials: 50 }, { successes: 0, trials: 60 }),
    );
    expect(both0.lower).toBeLessThan(0);
    expect(both0.upper).toBeGreaterThan(0);
  });

  it('never returns a non-finite number for any small table', () => {
    for (let nt = 0; nt <= 6; nt++) {
      for (let nc = 0; nc <= 6; nc++) {
        for (let xt = 0; xt <= nt; xt++) {
          for (let xc = 0; xc <= nc; xc++) {
            const t = { successes: xt, trials: nt };
            const c = { successes: xc, trials: nc };
            for (const estimate of [
              twoProportionZTest(t, c),
              newcombeDifferenceInterval(t, c),
              relativeUplift(t, c),
              relativeUpliftInterval(t, c),
            ]) {
              if (estimate.defined) {
                const numbers = JSON.stringify(estimate.value);
                expect(numbers).not.toMatch(/null|NaN|Infinity/);
              }
            }
          }
        }
      }
    }
  });
});

describe('zTestValidity', () => {
  it('flags arms that expect fewer than 10 conversions under the pooled rate', () => {
    const issues = zTestValidity([
      { variantKey: 'a', name: 'A', successes: 4, trials: 100 },
      { variantKey: 'b', name: 'B', successes: 6, trials: 100 },
    ]);
    expect(issues).toHaveLength(2);
    expect(issues[0]!.message).toBe(
      'A expects 5.0 conversions under the pooled rate; the normal approximation needs at least 10',
    );
  });

  it('flags too few non-conversions near 100 %', () => {
    const issues = zTestValidity([
      { variantKey: 'a', name: 'A', successes: 95, trials: 100 },
      { variantKey: 'b', name: 'B', successes: 96, trials: 100 },
    ]);
    expect(issues.map((i) => i.message)).toEqual([
      'A expects 4.5 non-conversions under the pooled rate; the normal approximation needs at least 10',
      'B expects 4.5 non-conversions under the pooled rate; the normal approximation needs at least 10',
    ]);
  });

  it('passes a large, well-populated sample', () => {
    expect(
      zTestValidity([
        { variantKey: 'a', name: 'A', successes: 440, trials: 10_560 },
        { variantKey: 'b', name: 'B', successes: 518, trials: 10_440 },
      ]),
    ).toEqual([]);
  });
});
