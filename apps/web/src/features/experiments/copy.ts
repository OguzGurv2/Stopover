import type { ExperimentMetric } from '@stopover/contracts';
import {
  formatPercent,
  formatPoints,
  formatPValue,
  type Estimate,
  type ExperimentAnalysis,
  type Interval,
  type MetricComparison,
  type VariantSummary,
} from '@stopover/experimentation';

/**
 * The words the dashboard puts next to the numbers. Kept here, pure and tested, because the
 * wording is part of the honesty: significance is never proof, and an unfinished experiment is
 * never a result.
 */

export function percent(estimate: Estimate<number>, digits = 2): string {
  return estimate.defined ? formatPercent(estimate.value, digits) : 'not defined';
}

export function points(estimate: Estimate<number>, digits = 2): string {
  return estimate.defined ? formatPoints(estimate.value, digits) : 'not defined';
}

export function relative(estimate: Estimate<number>): string {
  return estimate.defined ? formatPercent(estimate.value, 1, { sign: true }) : 'not defined';
}

/** "+0.23 to +1.36 pp" */
export function pointsInterval(estimate: Estimate<Interval>, digits = 2): string {
  if (!estimate.defined) return 'not defined';
  return `${formatPoints(estimate.value.lower, digits)} to ${formatPoints(estimate.value.upper, digits)}`;
}

/** "3.63% to 4.39%" */
export function percentInterval(estimate: Estimate<Interval>, digits = 2): string {
  if (!estimate.defined) return 'not defined';
  return `${formatPercent(estimate.value.lower, digits)} to ${formatPercent(estimate.value.upper, digits)}`;
}

export function relativeInterval(estimate: Estimate<Interval>): string {
  if (!estimate.defined) return 'not defined';
  return `${formatPercent(estimate.value.lower, 1, { sign: true })} to ${formatPercent(estimate.value.upper, 1, { sign: true })}`;
}

/** "p = 0.0058", "p < 0.0001" */
export function pValue(p: number): string {
  const text = formatPValue(p);
  return text.startsWith('<') ? `p ${text}` : `p = ${text}`;
}

export function variantLabel(variant: VariantSummary): string {
  return `${variant.letter}, ${variant.variant.name}`;
}

export const METRIC_NOUN: Readonly<Record<ExperimentMetric, string>> = {
  'reservation-conversion': 'reserved',
  'stay-view-clickthrough': 'opened a stay',
  'cancellation-rate': 'cancelled',
};

const METRIC_LABEL: Readonly<Record<ExperimentMetric, string>> = {
  'reservation-conversion': 'reservation conversion',
  'stay-view-clickthrough': 'stay-view click-through',
  'cancellation-rate': 'the cancellation rate',
};

export function primaryComparison(analysis: ExperimentAnalysis): MetricComparison | undefined {
  return analysis.comparisons.find((c) => c.role === 'primary');
}

/**
 * The result in one or two sentences: what was observed, then what it does and does not mean.
 * `alpha` and `confidence` come from the plan.
 */
export function resultSentences(analysis: ExperimentAnalysis): string[] {
  const comparison = primaryComparison(analysis);
  const control = analysis.variants.find((v) => v.variant.key === comparison?.control);
  const treatment = analysis.variants.find((v) => v.variant.key === comparison?.treatment);
  if (!comparison || !control || !treatment)
    return ['There is no control and treatment to compare.'];
  const metric = comparison.metric;
  const t = treatment.metrics[metric];
  const c = control.metrics[metric];
  if (!t.rate.defined) return [`No comparison yet: ${t.rate.reason} in ${treatment.letter}.`];
  if (!c.rate.defined) return [`No comparison yet: ${c.rate.reason} in ${control.letter}.`];
  const confidence = Math.round(analysis.plan.confidence * 100);
  const alpha = analysis.plan.alpha;
  const observed = `${treatment.letter} ${METRIC_NOUN[metric]} at ${percent(t.rate)} against ${percent(c.rate)} for ${control.letter}: a difference of ${points(comparison.difference)} (${confidence}% interval ${pointsInterval(comparison.differenceInterval)})`;
  if (!comparison.test.defined) {
    return [`${observed}. No test is possible: ${comparison.test.reason}.`];
  }
  const sentences = [`${observed}, ${pValue(comparison.test.value.pValue)}.`];
  const significant = comparison.test.value.pValue < alpha;
  const ready = analysis.readiness.decisionReady;
  if (ready && significant) {
    sentences.push(
      `Statistically significant at α = ${alpha}. With randomisation, a passed sample ratio check and the planned sample, this is evidence that ${treatment.letter} changes ${METRIC_LABEL[metric]}, under the assumptions listed below. It is an estimate, not proof: the true difference is plausibly anywhere in the interval.`,
    );
  } else if (ready) {
    sentences.push(
      `Not statistically significant at α = ${alpha}. The data are compatible with no difference and with any difference inside the interval; that is not evidence that the two designs perform the same.`,
    );
  } else if (significant) {
    sentences.push(
      `The p-value is below ${alpha}, but the result is not decision-ready, so it is not a finding. Results read early or from compromised data cross the threshold by chance far more often than ${Math.round(alpha * 100)}% of the time.`,
    );
  } else {
    sentences.push(
      'Provisional: the result is not decision-ready, so neither a difference nor its absence can be concluded.',
    );
  }
  return sentences;
}
