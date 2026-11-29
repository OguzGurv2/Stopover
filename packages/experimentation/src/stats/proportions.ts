import {
  assertCounts,
  assertProbability,
  defined,
  undefinedBecause,
  type Estimate,
  type Interval,
} from './estimate.js';
import { normalQuantile, twoSidedPValue } from './normal.js';

/**
 * Proportions and their comparison. Assumptions (ADR 0003):
 * - each participant is one independent Bernoulli trial: converted or not;
 * - participants are randomised individually, so the two arms are independent samples;
 * - the sample is large enough for the normal approximation (see `zTestValidity`).
 */

/** z for a two-sided interval at `confidence` (0.95 → 1.959963984540054). */
export function criticalValue(confidence: number): number {
  assertProbability(confidence, 'confidence');
  return normalQuantile(1 - (1 - confidence) / 2);
}

export function rate(successes: number, trials: number): Estimate<number> {
  assertCounts(successes, trials, 'rate');
  return trials === 0 ? undefinedBecause('no participants') : defined(successes / trials);
}

/**
 * Wilson score interval (Wilson 1927). Chosen over the textbook Wald interval p ± z·√(p(1−p)/n)
 * because Wald collapses to zero width at 0 or n successes and undercovers badly for small n or
 * rates near 0, which is exactly where conversion rates live. Wilson stays inside [0, 1] and has
 * close to nominal coverage. At 0 successes the lower limit is exactly 0; at n it is exactly 1.
 */
export function wilsonInterval(
  successes: number,
  trials: number,
  confidence = 0.95,
): Estimate<Interval> {
  assertCounts(successes, trials, 'wilsonInterval');
  if (trials === 0) return undefinedBecause('no participants');
  const z = criticalValue(confidence);
  const p = successes / trials;
  const z2 = z * z;
  const denominator = 1 + z2 / trials;
  const centre = (p + z2 / (2 * trials)) / denominator;
  const half = (z * Math.sqrt((p * (1 - p)) / trials + z2 / (4 * trials * trials))) / denominator;
  return defined({
    lower: successes === 0 ? 0 : Math.max(0, centre - half),
    upper: successes === trials ? 1 : Math.min(1, centre + half),
  });
}

export interface Arm {
  successes: number;
  trials: number;
}

/**
 * Interval for the difference p_treatment − p_control: Newcombe's hybrid score method
 * (Newcombe 1998, method 10), built from each arm's Wilson limits:
 *   lower = d − √((p_t − l_t)² + (u_c − p_c)²),  upper = d + √((u_t − p_t)² + (p_c − l_c)²).
 * It inherits Wilson's behaviour at 0 and 100 % and is well defined when either arm has no
 * conversions, where the Wald interval for a difference is degenerate. Matches statsmodels
 * `confint_proportions_2indep(method='newcomb')`.
 */
export function newcombeDifferenceInterval(
  treatment: Arm,
  control: Arm,
  confidence = 0.95,
): Estimate<Interval> {
  assertCounts(treatment.successes, treatment.trials, 'treatment');
  assertCounts(control.successes, control.trials, 'control');
  if (treatment.trials === 0 || control.trials === 0) {
    return undefinedBecause('an arm has no participants');
  }
  const wt = wilsonInterval(treatment.successes, treatment.trials, confidence);
  const wc = wilsonInterval(control.successes, control.trials, confidence);
  if (!wt.defined || !wc.defined) return undefinedBecause('an arm has no participants');
  const pt = treatment.successes / treatment.trials;
  const pc = control.successes / control.trials;
  const d = pt - pc;
  return defined({
    lower: d - Math.sqrt((pt - wt.value.lower) ** 2 + (wc.value.upper - pc) ** 2),
    upper: d + Math.sqrt((wt.value.upper - pt) ** 2 + (pc - wc.value.lower) ** 2),
  });
}

/** Relative uplift p_t / p_c − 1. Undefined when the control rate is zero. */
export function relativeUplift(treatment: Arm, control: Arm): Estimate<number> {
  assertCounts(treatment.successes, treatment.trials, 'treatment');
  assertCounts(control.successes, control.trials, 'control');
  if (treatment.trials === 0 || control.trials === 0) {
    return undefinedBecause('an arm has no participants');
  }
  if (control.successes === 0) {
    return undefinedBecause('the control rate is 0, so a relative change has no meaning');
  }
  return defined(treatment.successes / treatment.trials / (control.successes / control.trials) - 1);
}

/**
 * Interval for the relative uplift via the risk ratio on the log scale (Katz et al. 1978):
 * ln(RR) ± z·√(1/x_t − 1/n_t + 1/x_c − 1/n_c), then RR − 1. Needs at least one conversion in
 * each arm; otherwise the log ratio is unbounded and no interval is reported. Matches statsmodels
 * `confint_proportions_2indep(compare='ratio', method='log')`.
 */
export function relativeUpliftInterval(
  treatment: Arm,
  control: Arm,
  confidence = 0.95,
): Estimate<Interval> {
  const point = relativeUplift(treatment, control);
  if (!point.defined) return point;
  if (treatment.successes === 0) {
    return undefinedBecause('the treatment has no conversions, so the ratio interval is unbounded');
  }
  const z = criticalValue(confidence);
  const se = Math.sqrt(
    1 / treatment.successes - 1 / treatment.trials + 1 / control.successes - 1 / control.trials,
  );
  const logRatio = Math.log(point.value + 1);
  return defined({
    lower: Math.exp(logRatio - z * se) - 1,
    upper: Math.exp(logRatio + z * se) - 1,
  });
}

export interface ZTestResult {
  /** (p_t − p_c) / SE under H0, with the pooled rate. */
  z: number;
  /** Two-sided. */
  pValue: number;
  pooledRate: number;
  standardError: number;
}

/**
 * Pooled two-proportion z-test of H0: p_t = p_c, two-sided. Under H0 both arms share one rate,
 * so the standard error uses the pooled rate p̄ = (x_t + x_c) / (n_t + n_c):
 *   SE = √(p̄(1 − p̄)(1/n_t + 1/n_c)).
 * Undefined when p̄ is 0 or 1 (nobody or everybody converted): there is no variance to test
 * against. Equivalent to the chi-square test of a 2×2 table without continuity correction, and
 * to statsmodels `proportions_ztest`.
 */
export function twoProportionZTest(treatment: Arm, control: Arm): Estimate<ZTestResult> {
  assertCounts(treatment.successes, treatment.trials, 'treatment');
  assertCounts(control.successes, control.trials, 'control');
  if (treatment.trials === 0 || control.trials === 0) {
    return undefinedBecause('an arm has no participants');
  }
  const n = treatment.trials + control.trials;
  const pooled = (treatment.successes + control.successes) / n;
  if (pooled === 0) return undefinedBecause('no participant converted in either arm');
  if (pooled === 1) return undefinedBecause('every participant converted in both arms');
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / treatment.trials + 1 / control.trials));
  const z = (treatment.successes / treatment.trials - control.successes / control.trials) / se;
  return defined({ z, pValue: twoSidedPValue(z), pooledRate: pooled, standardError: se });
}

/** Expected successes and failures per arm below this make the normal approximation doubtful. */
export const MIN_EXPECTED_COUNT = 10;

export interface ValidityIssue {
  variantKey: string;
  message: string;
}

/**
 * The success–failure condition for the pooled z-test: under H0, every arm should expect at
 * least 10 successes and 10 failures, n·p̄ ≥ 10 and n·(1 − p̄) ≥ 10. Below that the normal
 * approximation to the binomial is poor, the p-value is unreliable, and the dashboard says so.
 */
export function zTestValidity(
  arms: readonly (Arm & { variantKey: string; name: string })[],
): ValidityIssue[] {
  const n = arms.reduce((sum, a) => sum + a.trials, 0);
  const x = arms.reduce((sum, a) => sum + a.successes, 0);
  if (n === 0) {
    return arms.map((a) => ({ variantKey: a.variantKey, message: `${a.name}: no participants` }));
  }
  const pooled = x / n;
  const issues: ValidityIssue[] = [];
  for (const arm of arms) {
    const expectedSuccesses = arm.trials * pooled;
    const expectedFailures = arm.trials * (1 - pooled);
    if (expectedSuccesses < MIN_EXPECTED_COUNT || expectedFailures < MIN_EXPECTED_COUNT) {
      const which = expectedSuccesses < expectedFailures ? 'conversions' : 'non-conversions';
      const value = Math.min(expectedSuccesses, expectedFailures);
      issues.push({
        variantKey: arm.variantKey,
        message: `${arm.name} expects ${value.toFixed(1)} ${which} under the pooled rate; the normal approximation needs at least ${MIN_EXPECTED_COUNT}`,
      });
    }
  }
  return issues;
}
