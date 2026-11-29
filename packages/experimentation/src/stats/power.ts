import { assertProbability } from './estimate.js';
import { normalCdf, normalQuantile } from './normal.js';

/**
 * Sample size for the pooled two-proportion z-test, two-sided (Fleiss, Levin & Paik 2003,
 * eq. 4.14, without continuity correction; the same formula as R's `power.prop.test`):
 *
 *   n_c = [z(1−α/2)·√(p̄q̄(1 + 1/k)) + z(1−β)·√(p_c q_c + p_t q_t / k)]² / δ²,  n_t = k·n_c
 *
 * with p_t = p_c + δ, k = n_t / n_c and p̄ = (p_c + k·p_t) / (1 + k). The first term is the
 * spread under H0 (pooled, as the test uses), the second under the alternative. Rounded up.
 */
export interface SampleSizeInput {
  /** Control rate expected before the test. */
  baselineRate: number;
  /** Absolute difference to detect (p_t − p_c); positive. A drop of the same size needs about the same n. */
  minimumDetectableEffect: number;
  /** Two-sided significance level. */
  alpha: number;
  /** 1 − β. */
  power: number;
  /** Treatment participants per control participant (1 for a 50/50 split). */
  ratio?: number;
}

export interface SampleSize {
  control: number;
  treatment: number;
  total: number;
}

function check(input: SampleSizeInput): Required<SampleSizeInput> {
  const { baselineRate, minimumDetectableEffect, alpha, power, ratio = 1 } = input;
  assertProbability(baselineRate, 'baselineRate');
  assertProbability(alpha, 'alpha');
  assertProbability(power, 'power');
  if (!(minimumDetectableEffect > 0)) {
    throw new RangeError('minimumDetectableEffect must be > 0');
  }
  if (!(baselineRate + minimumDetectableEffect < 1)) {
    throw new RangeError('baselineRate + minimumDetectableEffect must be < 1');
  }
  if (!(ratio > 0) || !Number.isFinite(ratio)) throw new RangeError('ratio must be > 0');
  return { baselineRate, minimumDetectableEffect, alpha, power, ratio };
}

/** Unrounded control-arm n, for tests and for the achieved-power inverse. */
export function controlSampleSizeExact(input: SampleSizeInput): number {
  const { baselineRate: pc, minimumDetectableEffect: delta, alpha, power, ratio: k } = check(input);
  const pt = pc + delta;
  const pBar = (pc + k * pt) / (1 + k);
  const zAlpha = normalQuantile(1 - alpha / 2);
  const zBeta = normalQuantile(power);
  const numerator =
    zAlpha * Math.sqrt(pBar * (1 - pBar) * (1 + 1 / k)) +
    zBeta * Math.sqrt(pc * (1 - pc) + (pt * (1 - pt)) / k);
  return (numerator * numerator) / (delta * delta);
}

export function requiredSampleSize(input: SampleSizeInput): SampleSize {
  const exact = controlSampleSizeExact(input);
  const ratio = input.ratio ?? 1;
  const control = Math.ceil(exact - 1e-9);
  const treatment = Math.ceil(exact * ratio - 1e-9);
  return { control, treatment, total: control + treatment };
}

/**
 * Power of the two-sided pooled test with `controlSize` control participants (and ratio·n
 * treatment), if the true difference equals the MDE: the probability of rejecting H0 in either
 * direction (as statsmodels `power_proportions_2indep` reports it). The sample-size formula above
 * ignores the far rejection region, so at the planned size this is a hair above the planned power.
 */
export function achievedPower(input: Omit<SampleSizeInput, 'power'>, controlSize: number): number {
  const {
    baselineRate: pc,
    minimumDetectableEffect: delta,
    alpha,
    ratio: k,
  } = check({
    ...input,
    power: 0.5,
  });
  if (!(controlSize > 0)) throw new RangeError('controlSize must be > 0');
  const nc = controlSize;
  const nt = controlSize * k;
  const pt = pc + delta;
  const pBar = (nc * pc + nt * pt) / (nc + nt);
  const seNull = Math.sqrt(pBar * (1 - pBar) * (1 / nc + 1 / nt));
  const seAlt = Math.sqrt((pc * (1 - pc)) / nc + (pt * (1 - pt)) / nt);
  const zAlpha = normalQuantile(1 - alpha / 2);
  return (
    normalCdf((delta - zAlpha * seNull) / seAlt) + normalCdf((-delta - zAlpha * seNull) / seAlt)
  );
}
