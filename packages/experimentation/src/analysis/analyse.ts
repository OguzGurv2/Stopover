import type {
  EventSource,
  ExperimentDefinition,
  ExperimentMetric,
  Variant,
} from '@stopover/contracts';
import { formatCount, formatPValue, formatPoints } from '../format.js';
import { defined, undefinedBecause, type Estimate, type Interval } from '../stats/estimate.js';
import { requiredSampleSize, achievedPower } from '../stats/power.js';
import {
  newcombeDifferenceInterval,
  rate,
  relativeUplift,
  relativeUpliftInterval,
  twoProportionZTest,
  wilsonInterval,
  zTestValidity,
  type ValidityIssue,
  type ZTestResult,
} from '../stats/proportions.js';
import { sampleRatioMismatch, type SrmResult } from '../stats/srm.js';
import { countMetric, METRICS, type Counts } from './metrics.js';
import {
  prepareExperimentData,
  type EventAccounting,
  type ParticipantOutcome,
} from './participants.js';

export type MetricRole = 'primary' | 'secondary' | 'guardrail';

export interface ProportionSummary extends Counts {
  rate: Estimate<number>;
  /** Wilson interval at the experiment's confidence level. */
  interval: Estimate<Interval>;
}

export interface Funnel {
  exposed: number;
  searched: number;
  viewed: number;
  reserved: number;
  cancelled: number;
}

export interface VariantSummary {
  variant: Variant;
  /** A, B, C… in definition order. */
  letter: string;
  participants: number;
  planned: number;
  funnel: Funnel;
  metrics: Record<ExperimentMetric, ProportionSummary>;
}

export type GuardrailStatus = 'breached' | 'worse' | 'inconclusive' | 'within-tolerance';

export interface GuardrailAssessment {
  maxIncrease: number;
  status: Estimate<GuardrailStatus>;
  message: string;
}

export interface MetricComparison {
  metric: ExperimentMetric;
  role: MetricRole;
  control: string;
  treatment: string;
  /** p_t − p_c. */
  difference: Estimate<number>;
  /** Newcombe hybrid score interval for the difference. */
  differenceInterval: Estimate<Interval>;
  /** p_t / p_c − 1. */
  relative: Estimate<number>;
  /** Katz log interval for the ratio, minus 1. */
  relativeInterval: Estimate<Interval>;
  test: Estimate<ZTestResult>;
  /** p < α. Undefined when the test is. */
  significant: Estimate<boolean>;
  /** Success–failure condition problems; non-empty means the p-value is unreliable. */
  validityIssues: ValidityIssue[];
  /**
   * The z-test (pooled SE) and the interval (score-based limits) are different methods and can
   * disagree right at the threshold. False when one says "significant" and the other does not.
   */
  intervalAgreesWithTest: boolean | null;
  guardrail: GuardrailAssessment | null;
}

export interface Readiness {
  decisionReady: boolean;
  /** Why the result must not be acted on yet. Empty when decision-ready. */
  reasons: string[];
  /** True statements to keep in mind even when decision-ready. */
  warnings: string[];
}

export interface PlanStatus {
  alpha: number;
  confidence: number;
  power: number;
  baselineRate: number;
  minimumDetectableEffect: number;
  /** Planned participants per variant. */
  planned: Record<string, number>;
  plannedTotal: number;
  observedTotal: number;
  /** Share of the planned total reached, 0–1+ (can exceed 1). */
  progress: number;
  reached: boolean;
  /** Power to detect the MDE with the arm sizes observed so far. */
  achievedPower: Estimate<number>;
}

export interface ExperimentAnalysis {
  experimentKey: string;
  source: EventSource;
  status: ExperimentDefinition['status'];
  variants: VariantSummary[];
  comparisons: MetricComparison[];
  srm: SrmResult;
  plan: PlanStatus;
  readiness: Readiness;
  accounting: EventAccounting;
  inconsistentParticipants: number;
  unknownVariantParticipants: number;
  /** In entry order; feeds the cumulative ("peeking") view. */
  participants: ParticipantOutcome[];
}

export interface AnalyseOptions {
  source: EventSource;
  /** See `PrepareOptions.validate`. */
  validate?: boolean;
}

const LETTERS = 'ABCDE';

/**
 * Planned participants per variant. For the configured split the stored plan is used as is; when
 * the weights are unequal (the simulator lets a reader try that) it is recomputed for each
 * treatment's ratio to the control, because an unequal split needs more participants in total
 * for the same power.
 */
export function plannedSampleSizes(
  definition: Pick<ExperimentDefinition, 'variants' | 'plan'>,
): Record<string, number> {
  const control = definition.variants.find((v) => v.isControl);
  const planned: Record<string, number> = {};
  const weighted = definition.variants.filter((v) => v.weightBps > 0);
  const equal = weighted.every((v) => v.weightBps === weighted[0]?.weightBps);
  for (const variant of definition.variants) planned[variant.key] = 0;
  if (!control || control.weightBps === 0) return planned;
  if (equal) {
    for (const variant of weighted) planned[variant.key] = definition.plan.sampleSizePerVariant;
    return planned;
  }
  for (const treatment of weighted) {
    if (treatment.isControl) continue;
    const size = requiredSampleSize({
      ...definition.plan,
      ratio: treatment.weightBps / control.weightBps,
    });
    planned[treatment.key] = size.treatment;
    planned[control.key] = Math.max(planned[control.key] ?? 0, size.control);
  }
  return planned;
}

function summarise(counts: Counts, confidence: number): ProportionSummary {
  return {
    ...counts,
    rate: rate(counts.successes, counts.trials),
    interval: wilsonInterval(counts.successes, counts.trials, confidence),
  };
}

function assessGuardrail(interval: Estimate<Interval>, maxIncrease: number): GuardrailAssessment {
  const tolerance = formatPoints(maxIncrease, 1, { sign: false });
  if (!interval.defined) {
    return {
      maxIncrease,
      status: undefinedBecause(interval.reason),
      message: `Cannot be assessed yet: ${interval.reason}.`,
    };
  }
  const { lower, upper } = interval.value;
  if (lower > maxIncrease) {
    return {
      maxIncrease,
      status: defined('breached'),
      message: `Breached: the whole interval is above the ${tolerance} tolerance.`,
    };
  }
  if (lower > 0) {
    return {
      maxIncrease,
      status: defined('worse'),
      message: `Higher than control (the interval excludes zero), though it may be within the ${tolerance} tolerance.`,
    };
  }
  if (upper > maxIncrease) {
    return {
      maxIncrease,
      status: defined('inconclusive'),
      message: `Inconclusive: the data cannot yet rule out a rise of more than ${tolerance}.`,
    };
  }
  return {
    maxIncrease,
    status: defined('within-tolerance'),
    message: `Within tolerance: the interval rules out a rise of more than ${tolerance}.`,
  };
}

function compare(
  metric: ExperimentMetric,
  role: MetricRole,
  control: VariantSummary,
  treatment: VariantSummary,
  alpha: number,
  confidence: number,
  maxIncrease: number | null,
): MetricComparison {
  const c = control.metrics[metric];
  const t = treatment.metrics[metric];
  const test = twoProportionZTest(t, c);
  const differenceInterval = newcombeDifferenceInterval(t, c, confidence);
  const difference =
    c.rate.defined && t.rate.defined
      ? defined(t.rate.value - c.rate.value)
      : undefinedBecause<number>('an arm has no participants');
  const significant: Estimate<boolean> = test.defined
    ? defined(test.value.pValue < alpha)
    : undefinedBecause(test.reason);
  let intervalAgreesWithTest: boolean | null = null;
  if (test.defined && differenceInterval.defined) {
    const excludesZero = differenceInterval.value.lower > 0 || differenceInterval.value.upper < 0;
    intervalAgreesWithTest = excludesZero === test.value.pValue < alpha;
  }
  return {
    metric,
    role,
    control: control.variant.key,
    treatment: treatment.variant.key,
    difference,
    differenceInterval,
    relative: relativeUplift(t, c),
    relativeInterval: relativeUpliftInterval(t, c, confidence),
    test,
    significant,
    validityIssues: zTestValidity([
      { ...c, variantKey: control.variant.key, name: control.letter },
      { ...t, variantKey: treatment.variant.key, name: treatment.letter },
    ]),
    intervalAgreesWithTest,
    guardrail: maxIncrease === null ? null : assessGuardrail(differenceInterval, maxIncrease),
  };
}

/**
 * Full analysis of one experiment for one event source. Never throws on bad data: problems in
 * the events are counted in `accounting`; problems in the statistics are `Estimate`s with a
 * reason; and anything that makes the result unsafe to act on is a readiness reason.
 */
export function analyseExperiment(
  definition: ExperimentDefinition,
  events: readonly unknown[],
  { source, validate = true }: AnalyseOptions,
): ExperimentAnalysis {
  const prepared = prepareExperimentData(definition, events, { source, validate });
  const { participants } = prepared;
  const alpha = definition.plan.alpha;
  const confidence = 1 - alpha;
  const planned = plannedSampleSizes(definition);
  const metricKeys = Object.keys(METRICS) as ExperimentMetric[];

  const variants: VariantSummary[] = definition.variants.map((variant, index) => {
    const funnel: Funnel = { exposed: 0, searched: 0, viewed: 0, reserved: 0, cancelled: 0 };
    for (const p of participants) {
      if (p.variantKey !== variant.key) continue;
      funnel.exposed++;
      if (p.searched) funnel.searched++;
      if (p.viewed) funnel.viewed++;
      if (p.reserved) funnel.reserved++;
      if (p.cancelled) funnel.cancelled++;
    }
    const metrics = Object.fromEntries(
      metricKeys.map((m) => [m, summarise(countMetric(participants, m, variant.key), confidence)]),
    ) as Record<ExperimentMetric, ProportionSummary>;
    return {
      variant,
      letter: LETTERS[index] ?? String(index + 1),
      participants: funnel.exposed,
      planned: planned[variant.key] ?? 0,
      funnel,
      metrics,
    };
  });

  const control = variants.find((v) => v.variant.isControl);
  const treatments = variants.filter((v) => !v.variant.isControl && v.variant.weightBps > 0);
  const comparisons: MetricComparison[] = [];
  if (control) {
    const roles: [ExperimentMetric, MetricRole, number | null][] = [
      [definition.metrics.primary, 'primary', null],
      ...definition.metrics.secondary.map((m): [ExperimentMetric, MetricRole, null] => [
        m,
        'secondary',
        null,
      ]),
      ...definition.metrics.guardrails.map((g): [ExperimentMetric, MetricRole, number] => [
        g.metric,
        'guardrail',
        g.maxIncrease,
      ]),
    ];
    for (const treatment of treatments) {
      for (const [metric, role, maxIncrease] of roles) {
        comparisons.push(compare(metric, role, control, treatment, alpha, confidence, maxIncrease));
      }
    }
  }

  const srm = sampleRatioMismatch(
    variants.map((v) => ({
      variantKey: v.variant.key,
      observed: v.participants,
      weightBps: v.variant.weightBps,
    })),
  );

  const weighted = variants.filter((v) => v.variant.weightBps > 0);
  const plannedTotal = weighted.reduce((sum, v) => sum + v.planned, 0);
  const observedTotal = weighted.reduce((sum, v) => sum + v.participants, 0);
  const reached = weighted.length > 0 && weighted.every((v) => v.participants >= v.planned);
  // Power against the MDE with the arm sizes observed so far (first treatment vs control).
  const firstTreatment = treatments[0];
  const powerNow =
    control && firstTreatment && control.participants > 0 && firstTreatment.participants > 0
      ? defined(
          achievedPower(
            {
              baselineRate: definition.plan.baselineRate,
              minimumDetectableEffect: definition.plan.minimumDetectableEffect,
              alpha,
              ratio: firstTreatment.participants / control.participants,
            },
            control.participants,
          ),
        )
      : undefinedBecause<number>('an arm has no participants yet');

  const plan: PlanStatus = {
    alpha,
    confidence,
    power: definition.plan.power,
    baselineRate: definition.plan.baselineRate,
    minimumDetectableEffect: definition.plan.minimumDetectableEffect,
    planned,
    plannedTotal,
    observedTotal,
    progress: plannedTotal > 0 ? observedTotal / plannedTotal : 0,
    reached,
    achievedPower: powerNow,
  };

  return {
    experimentKey: definition.key,
    source,
    status: definition.status,
    variants,
    comparisons,
    srm,
    plan,
    readiness: assessReadiness(definition, variants, comparisons, srm, plan, prepared),
    accounting: prepared.accounting,
    inconsistentParticipants: prepared.inconsistentParticipants,
    unknownVariantParticipants: prepared.unknownVariantParticipants,
    participants,
  };
}

/**
 * Fixed-horizon decision readiness (owner decision). Decision-ready only when every condition
 * holds; each failed one is a plain-language reason. Significance is never a reason to stop:
 * a significant result before the planned sample is still not decision-ready.
 */
function assessReadiness(
  definition: ExperimentDefinition,
  variants: readonly VariantSummary[],
  comparisons: readonly MetricComparison[],
  srm: SrmResult,
  plan: PlanStatus,
  prepared: { inconsistentParticipants: number; unknownVariantParticipants: number },
): Readiness {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const weighted = variants.filter((v) => v.variant.weightBps > 0);
  const progress = weighted
    .map((v) => `${v.letter} has ${formatCount(v.participants)} of ${formatCount(v.planned)}`)
    .join(', ');

  if (definition.status === 'draft') reasons.push('The experiment has not started.');
  if (!plan.reached) {
    reasons.push(
      definition.status === 'stopped'
        ? `Stopped early: the experiment was stopped before every variant reached its planned sample (${progress}). A result from a run cut short is biased towards whatever was happening when it stopped.`
        : `Planned sample not reached: ${progress}. Results before then are not decision-ready, however small the p-value.`,
    );
  }

  if (!srm.checked) {
    reasons.push(`The sample ratio could not be checked: ${srm.reason}.`);
  } else if (srm.mismatch) {
    const shares = srm.arms.map((a) => `${(a.observedShare * 100).toFixed(1)}%`).join(' / ');
    const expected = srm.arms.map((a) => `${(a.expectedShare * 100).toFixed(0)}%`).join(' / ');
    reasons.push(
      `Sample ratio mismatch: participants split ${shares} against a configured ${expected} (χ² = ${srm.chiSquare.toFixed(1)}, p ${srm.pValue < 0.0001 ? '< 0.0001' : `= ${formatPValue(srm.pValue)}`}). Something lost or added participants unevenly, so the arms may not be comparable and no uplift should be trusted until the cause is found.`,
    );
  }

  const primary = comparisons.filter((c) => c.role === 'primary');
  if (primary.length === 0) {
    reasons.push('There is no control and treatment pair to compare.');
  }
  for (const comparison of primary) {
    if (!comparison.test.defined) {
      // No test at all: whether its approximation would hold is moot.
      reasons.push(`The primary test is undefined: ${comparison.test.reason}.`);
    } else {
      for (const issue of comparison.validityIssues) {
        reasons.push(`Normal approximation not valid: ${issue.message}.`);
      }
    }
    if (comparison.intervalAgreesWithTest === false) {
      warnings.push(
        'The p-value and the confidence interval disagree about significance (they use different approximations and this happens right at the threshold). Treat the result as borderline.',
      );
    }
  }

  if (prepared.inconsistentParticipants > 0) {
    warnings.push(
      `${formatCount(prepared.inconsistentParticipants)} participant${prepared.inconsistentParticipants === 1 ? ' was' : 's were'} exposed to more than one variant and excluded. If that happens more in one variant it biases the comparison; find the cause.`,
    );
  }
  if (prepared.unknownVariantParticipants > 0) {
    warnings.push(
      `${formatCount(prepared.unknownVariantParticipants)} participant${prepared.unknownVariantParticipants === 1 ? '' : 's'} saw a variant this experiment does not define and ${prepared.unknownVariantParticipants === 1 ? 'was' : 'were'} excluded.`,
    );
  }
  if (primary.length > 1) {
    warnings.push(
      'Several treatments are compared with the control at the same α without correction, so the chance of at least one false positive is higher than α.',
    );
  }
  if (definition.metrics.secondary.length + definition.metrics.guardrails.length > 0) {
    warnings.push(
      'Secondary and guardrail metrics are not corrected for multiple comparisons; read their p-values as descriptive, not as separate findings.',
    );
  }

  return { decisionReady: reasons.length === 0, reasons, warnings };
}
