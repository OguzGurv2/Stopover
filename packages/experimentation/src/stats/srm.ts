import { chiSquareSurvival } from './chi-square.js';

/**
 * Sample-ratio mismatch: are the observed participants per variant consistent with the
 * configured weights? Chi-square goodness of fit with k − 1 degrees of freedom:
 *   χ² = Σ (observed − expected)² / expected,  expected_i = N · weight_i / Σ weights.
 *
 * A mismatch means something between assignment and analysis lost or added participants
 * unevenly (a variant that crashes before logging its exposure, a redirect, a bot filter,
 * a logging bug). Then the arms are no longer comparable and no uplift can be trusted, however
 * small its p-value. The threshold is strict (p < 0.001) because the check runs on every look
 * and a false alarm stops a valid experiment.
 */
export const SRM_P_VALUE_THRESHOLD = 0.001;
/** Chi-square needs every expected count to be at least 5 to be trustworthy. */
export const SRM_MIN_EXPECTED = 5;

export interface SrmInputArm {
  variantKey: string;
  observed: number;
  weightBps: number;
}

export interface SrmArm extends SrmInputArm {
  expected: number;
  observedShare: number;
  expectedShare: number;
}

export type SrmResult =
  | {
      checked: true;
      chiSquare: number;
      degreesOfFreedom: number;
      pValue: number;
      /** p < threshold, or anyone at all in a variant whose weight is 0. */
      mismatch: boolean;
      /** Participants observed in variants with weight 0 (should be none). */
      unexpected: number;
      arms: SrmArm[];
    }
  | { checked: false; reason: string };

export function sampleRatioMismatch(
  arms: readonly SrmInputArm[],
  threshold = SRM_P_VALUE_THRESHOLD,
): SrmResult {
  for (const arm of arms) {
    if (!Number.isInteger(arm.observed) || arm.observed < 0) {
      throw new RangeError('sampleRatioMismatch: observed counts must be non-negative integers');
    }
    if (!(arm.weightBps >= 0)) throw new RangeError('sampleRatioMismatch: weights must be >= 0');
  }
  const active = arms.filter((a) => a.weightBps > 0);
  if (active.length < 2) return { checked: false, reason: 'needs at least two weighted variants' };
  const unexpected = arms.filter((a) => a.weightBps === 0).reduce((s, a) => s + a.observed, 0);
  const total = active.reduce((sum, a) => sum + a.observed, 0);
  const weightSum = active.reduce((sum, a) => sum + a.weightBps, 0);
  if (total === 0) return { checked: false, reason: 'no participants yet' };
  const withExpected: SrmArm[] = active.map((a) => ({
    ...a,
    expected: (total * a.weightBps) / weightSum,
    observedShare: a.observed / total,
    expectedShare: a.weightBps / weightSum,
  }));
  const smallest = Math.min(...withExpected.map((a) => a.expected));
  if (smallest < SRM_MIN_EXPECTED && unexpected === 0) {
    return {
      checked: false,
      reason: `too few participants: a variant expects ${smallest.toFixed(1)}, the check needs at least ${SRM_MIN_EXPECTED}`,
    };
  }
  const chiSquare = withExpected.reduce(
    (sum, a) => sum + (a.observed - a.expected) ** 2 / a.expected,
    0,
  );
  const degreesOfFreedom = withExpected.length - 1;
  const pValue = chiSquareSurvival(chiSquare, degreesOfFreedom);
  return {
    checked: true,
    chiSquare,
    degreesOfFreedom,
    pValue,
    mismatch: pValue < threshold || unexpected > 0,
    unexpected,
    arms: withExpected,
  };
}
