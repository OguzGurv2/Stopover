import type { ExperimentDefinition, FeatureFlag } from '@stopover/contracts';

/**
 * The static experiment and flag config (owner decision: one config, read by both modes). The
 * demo stores start/stop overrides in the browser; the local API will store them in
 * PostgreSQL. Everything else (variants, weights, salt, metrics, plan) comes from here.
 */

/**
 * Search card design, A/B.
 *
 * Plan (fixed horizon, ADR 0003). The primary metric is reservation conversion per exposed
 * participant. Assumed baseline 4.0 %: a plausible share of searchers who reserve on a travel
 * results page, and close to what the demo's simulator produces for variant A by default.
 * Minimum detectable effect 0.8 percentage points (4.0 % → 4.8 %, a 20 % relative lift), at
 * α = 0.05 two-sided and 80 % power: 10 317 participants per variant.
 *
 * 20 % relative is a large effect for a card redesign. It was chosen so that the planned sample
 * is one the in-browser simulator can produce instantly. A production test would size the MDE
 * from what a change is worth and the traffic available; detecting 5 % relative here would need
 * about 154 000 participants per variant (the dashboard's power panel shows this).
 */
export const SEARCH_CARD_EXPERIMENT: ExperimentDefinition = {
  key: 'search-card-design',
  name: 'Search card design',
  hypothesis:
    'Leading with the total price and its parts, spelling out the cancellation terms and making "Choose a room" the primary action helps guests decide, so more exposed guests reserve.',
  status: 'running',
  trafficAllocationBps: 10_000,
  variants: [
    {
      key: 'standard',
      name: 'Standard',
      description:
        'Balanced card: the total sits in the side column, a compact cancellation line, a secondary "See rooms" action.',
      weightBps: 5_000,
      isControl: true,
    },
    {
      key: 'total-first',
      name: 'Total-first',
      description:
        'The total leads with room, cleaning and tax amounts underneath, cancellation terms are spelled out, and "Choose a room" is a full-width primary button.',
      weightBps: 5_000,
      isControl: false,
    },
  ],
  metrics: {
    primary: 'reservation-conversion',
    secondary: ['stay-view-clickthrough'],
    guardrails: [{ metric: 'cancellation-rate', maxIncrease: 0.02 }],
  },
  plan: {
    baselineRate: 0.04,
    minimumDetectableEffect: 0.008,
    alpha: 0.05,
    power: 0.8,
    sampleSizePerVariant: 10_317,
  },
  salt: 'search-card-design-v1',
  startedAt: '2026-11-29T00:00:00.000Z',
  stoppedAt: null,
};

export const EXPERIMENTS: readonly ExperimentDefinition[] = [SEARCH_CARD_EXPERIMENT];

/** A flag whose values are known at compile time, so the UI can type its props with them. */
export interface TypedFlag<V extends string> extends FeatureFlag {
  values: V[];
  defaultValue: V;
  experiment: { key: string; values: Record<string, V> } | null;
}

/** Values of the search-card flag; the web app's card component accepts exactly these. */
export const SEARCH_CARD_VALUES = ['standard', 'total-first'] as const;
export type SearchCardValue = (typeof SEARCH_CARD_VALUES)[number];

export const FEATURE_FLAGS = {
  'search-card': {
    key: 'search-card',
    description: 'Which card design the search results list renders.',
    values: [...SEARCH_CARD_VALUES],
    defaultValue: 'standard',
    experiment: {
      key: SEARCH_CARD_EXPERIMENT.key,
      values: { standard: 'standard', 'total-first': 'total-first' },
    },
  } satisfies TypedFlag<SearchCardValue>,
};

export type FlagKey = keyof typeof FEATURE_FLAGS;
export type FlagValue<K extends FlagKey> = (typeof FEATURE_FLAGS)[K]['values'][number];
