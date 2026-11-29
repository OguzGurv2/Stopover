import type { ExperimentDefinition, ExperimentMetric } from '@stopover/contracts';
import { createRng } from '@stopover/domain';
import { plannedSampleSizes } from './analysis/analyse.js';
import { METRICS } from './analysis/metrics.js';
import type { ParticipantOutcome } from './analysis/participants.js';
import { defined, undefinedBecause, type Estimate, type Interval } from './stats/estimate.js';
import { newcombeDifferenceInterval, twoProportionZTest } from './stats/proportions.js';

/**
 * Why looking at a fixed-horizon test repeatedly misleads.
 *
 * A p-value is calibrated for one look at a sample size fixed in advance. Under no true
 * difference it wanders as data arrive, and the chance that it dips below α at *some* look is
 * much larger than α. Stopping at the first dip turns a 5 % false-positive rate into something
 * like 20–30 % with twenty looks. These helpers compute the cumulative view for one run and the
 * actual false-positive rate of "peek and stop" for A/A runs, so the dashboard can show both.
 */
export interface Look {
  /** Exposed participants so far (all variants). */
  participants: number;
  difference: Estimate<number>;
  interval: Estimate<Interval>;
  pValue: Estimate<number>;
}

export interface CumulativeView {
  looks: Look[];
  /** Participants at which every variant first reached its planned sample, if it did. */
  plannedAt: number | null;
  plannedTotal: number;
}

export function cumulativeLooks(
  definition: Pick<ExperimentDefinition, 'variants' | 'plan'>,
  participants: readonly ParticipantOutcome[],
  metric: ExperimentMetric,
  lookCount = 40,
): CumulativeView {
  const control = definition.variants.find((v) => v.isControl);
  const treatment = definition.variants.find((v) => !v.isControl && v.weightBps > 0);
  const planned = plannedSampleSizes(definition);
  const plannedTotal = Object.values(planned).reduce((s, n) => s + n, 0);
  if (!control || !treatment || participants.length === 0) {
    return { looks: [], plannedAt: null, plannedTotal };
  }
  const m = METRICS[metric];
  const confidence = 1 - definition.plan.alpha;
  const arms = {
    [control.key]: { successes: 0, trials: 0, exposed: 0 },
    [treatment.key]: { successes: 0, trials: 0, exposed: 0 },
  };
  const checkpoints = new Set<number>();
  for (let i = 1; i <= lookCount; i++) {
    checkpoints.add(Math.max(1, Math.round((participants.length * i) / lookCount)));
  }
  const looks: Look[] = [];
  let plannedAt: number | null = null;
  participants.forEach((p, index) => {
    const arm = arms[p.variantKey];
    if (arm) {
      arm.exposed++;
      if (m.eligible(p)) {
        arm.trials++;
        if (m.success(p)) arm.successes++;
      }
    }
    const c = arms[control.key]!;
    const t = arms[treatment.key]!;
    if (
      plannedAt === null &&
      c.exposed >= (planned[control.key] ?? Infinity) &&
      t.exposed >= (planned[treatment.key] ?? Infinity)
    ) {
      plannedAt = index + 1;
    }
    if (!checkpoints.has(index + 1)) return;
    const test = twoProportionZTest(t, c);
    looks.push({
      participants: index + 1,
      difference:
        c.trials > 0 && t.trials > 0
          ? defined(t.successes / t.trials - c.successes / c.trials)
          : undefinedBecause('an arm has no participants'),
      interval: newcombeDifferenceInterval(t, c, confidence),
      pValue: test.defined ? defined(test.value.pValue) : undefinedBecause(test.reason),
    });
  });
  return { looks, plannedAt, plannedTotal };
}

export interface PeekingSimulationInput {
  seed: number;
  /** Number of simulated A/A experiments. */
  runs: number;
  /** Participants per run, both arms together (the planned total). */
  participants: number;
  /** True conversion rate, the same in both arms. */
  rate: number;
  /** Evenly spaced looks, the last one at `participants`. */
  looks: number;
  alpha: number;
}

export interface PeekingSimulationResult {
  runs: number;
  /** Share of runs with p < α at any look: the false-positive rate of "peek and stop". */
  anyLook: number;
  /** Share of runs with p < α at the final look only: close to α, as designed. */
  finalLook: number;
}

/**
 * A/A Monte Carlo: both arms share one true rate, so every "significant" result is a false
 * positive. Each participant is assigned 50/50 and converts with probability `rate`.
 */
export function peekingFalsePositiveRate(input: PeekingSimulationInput): PeekingSimulationResult {
  const { seed, runs, participants, rate, looks, alpha } = input;
  if (!(rate > 0 && rate < 1)) throw new RangeError('rate must be in (0, 1)');
  if (!Number.isInteger(runs) || runs < 1) throw new RangeError('runs must be a positive integer');
  if (!Number.isInteger(looks) || looks < 1) throw new RangeError('looks must be ≥ 1');
  if (!Number.isInteger(participants) || participants < looks) {
    throw new RangeError('participants must be an integer ≥ looks');
  }
  const rng = createRng(seed);
  const checkpoints = Array.from({ length: looks }, (_, i) =>
    Math.round((participants * (i + 1)) / looks),
  );
  let anyLook = 0;
  let finalLook = 0;
  for (let run = 0; run < runs; run++) {
    const a = { successes: 0, trials: 0 };
    const b = { successes: 0, trials: 0 };
    let crossed = false;
    let next = 0;
    for (let i = 1; i <= participants; i++) {
      const arm = rng.next() < 0.5 ? a : b;
      arm.trials++;
      if (rng.next() < rate) arm.successes++;
      if (i !== checkpoints[next]) continue;
      next++;
      const test = twoProportionZTest(b, a);
      const significant = test.defined && test.value.pValue < alpha;
      if (significant) crossed = true;
      if (next === looks && significant) finalLook++;
    }
    if (crossed) anyLook++;
  }
  return { runs, anyLook: anyLook / runs, finalLook: finalLook / runs };
}
