import type { ExperimentMetric } from '@stopover/contracts';
import type { ParticipantOutcome } from './participants.js';

/**
 * Metric definitions, all participant-level proportions over participants who entered the
 * experiment (first exposure) and acted afterwards.
 */
export interface MetricDefinition {
  key: ExperimentMetric;
  label: string;
  /** What one success and one trial are, in words. */
  description: string;
  /** Lower is better (guardrails such as cancellations). */
  lowerIsBetter: boolean;
  /** Whether a participant is in the denominator. */
  eligible: (p: ParticipantOutcome) => boolean;
  success: (p: ParticipantOutcome) => boolean;
}

export const METRICS: Readonly<Record<ExperimentMetric, MetricDefinition>> = {
  'reservation-conversion': {
    key: 'reservation-conversion',
    label: 'Reservation conversion',
    description:
      'Exposed participants who made at least one reservation after first seeing the cards.',
    lowerIsBetter: false,
    eligible: () => true,
    success: (p) => p.reserved,
  },
  'stay-view-clickthrough': {
    key: 'stay-view-clickthrough',
    label: 'Stay-view click-through',
    description: 'Exposed participants who opened at least one stay after first seeing the cards.',
    lowerIsBetter: false,
    eligible: () => true,
    success: (p) => p.viewed,
  },
  'cancellation-rate': {
    key: 'cancellation-rate',
    label: 'Cancellation rate',
    description:
      'Participants who reserved after exposure and then cancelled one of those reservations. The denominator (who reserves) can itself change with the variant, so this is a warning signal, not a randomised effect estimate.',
    lowerIsBetter: true,
    eligible: (p) => p.reserved,
    success: (p) => p.cancelled,
  },
};

export interface Counts {
  successes: number;
  trials: number;
}

export function countMetric(
  participants: readonly ParticipantOutcome[],
  metric: ExperimentMetric,
  variantKey: string,
): Counts {
  const definition = METRICS[metric];
  let successes = 0;
  let trials = 0;
  for (const p of participants) {
    if (p.variantKey !== variantKey || !definition.eligible(p)) continue;
    trials++;
    if (definition.success(p)) successes++;
  }
  return { successes, trials };
}
