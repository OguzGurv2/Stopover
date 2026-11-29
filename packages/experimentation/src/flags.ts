import type { ExperimentAssignment, ExperimentDefinition, FeatureFlag } from '@stopover/contracts';
import { assign } from './assignment.js';

/** Why a participant got the value they got. Exposure is logged only for `experiment`. */
export type FlagReason =
  /** A running experiment enrolled the participant; the value is their variant's. */
  | 'experiment'
  /** The flag has no experiment. */
  | 'no-experiment'
  /** The experiment exists but is draft or stopped. */
  | 'experiment-not-running'
  /** Running, but this participant's allocation bucket is outside the traffic allocation. */
  | 'outside-traffic-allocation'
  /** The flag names an experiment the definitions do not contain (config error: fail safe). */
  | 'experiment-missing'
  /** The experiment has a variant the flag does not map (config error: fail safe). */
  | 'variant-unmapped';

export interface FlagDecision<V extends string = string> {
  flagKey: string;
  value: V;
  reason: FlagReason;
  /** Present only when the value comes from an experiment: what to log as the exposure. */
  exposure: { experimentKey: string; variantKey: string; runStartedAt: string | null } | null;
  assignment: ExperimentAssignment | null;
}

/**
 * Evaluates a flag for one participant. Pure: same flag, definitions and participant, same
 * decision. Every path that is not a clean enrolment serves the default and asks for no
 * exposure, so a misconfiguration can only ever fall back to the control experience.
 */
export function evaluateFlag<V extends string>(
  flag: FeatureFlag & { defaultValue: V; values: V[] },
  experiments: readonly ExperimentDefinition[],
  participantId: string,
): FlagDecision<V> {
  const fallback = (reason: FlagReason, assignment: ExperimentAssignment | null = null) => ({
    flagKey: flag.key,
    value: flag.defaultValue,
    reason,
    exposure: null,
    assignment,
  });
  if (!flag.experiment) return fallback('no-experiment');
  const experiment = experiments.find((e) => e.key === flag.experiment?.key);
  if (!experiment) return fallback('experiment-missing');
  const assignment = assign(experiment, participantId);
  if (!assignment.enrolled) {
    return fallback(
      assignment.reason === 'not-running' ? 'experiment-not-running' : 'outside-traffic-allocation',
      assignment,
    );
  }
  const value = flag.experiment.values[assignment.variantKey] as V | undefined;
  if (value === undefined || !flag.values.includes(value)) {
    return fallback('variant-unmapped', assignment);
  }
  return {
    flagKey: flag.key,
    value,
    reason: 'experiment',
    exposure: {
      experimentKey: experiment.key,
      variantKey: assignment.variantKey,
      runStartedAt: experiment.startedAt,
    },
    assignment,
  };
}

/** Config check used by tests (and the API at start-up): every flag resolves cleanly. */
export function validateFlags(
  flags: readonly FeatureFlag[],
  experiments: readonly ExperimentDefinition[],
): string[] {
  const problems: string[] = [];
  for (const flag of flags) {
    if (!flag.values.includes(flag.defaultValue)) {
      problems.push(`${flag.key}: default "${flag.defaultValue}" is not one of its values`);
    }
    if (!flag.experiment) continue;
    const experiment = experiments.find((e) => e.key === flag.experiment?.key);
    if (!experiment) {
      problems.push(`${flag.key}: experiment "${flag.experiment.key}" is not defined`);
      continue;
    }
    for (const variant of experiment.variants) {
      const value = flag.experiment.values[variant.key];
      if (value === undefined) {
        problems.push(`${flag.key}: variant "${variant.key}" has no value`);
      } else if (!flag.values.includes(value)) {
        problems.push(`${flag.key}: variant "${variant.key}" maps to unknown value "${value}"`);
      }
    }
    const control = experiment.variants.find((v) => v.isControl);
    if (control && flag.experiment.values[control.key] !== flag.defaultValue) {
      problems.push(`${flag.key}: the default must be the control's value`);
    }
  }
  return problems;
}
