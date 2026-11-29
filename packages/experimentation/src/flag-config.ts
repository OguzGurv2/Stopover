import type { FeatureFlag } from '@stopover/contracts';

/**
 * Feature flags (owner decision: one static config, read by both modes). Separate from the
 * experiment definitions on purpose: every page that reads a flag ships this module, while the
 * definitions, with their texts, load only with the experiment service and the dashboard.
 */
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
      // A literal, not SEARCH_CARD_EXPERIMENT.key, so this module does not depend on the
      // definitions. validateFlags (tested) keeps the two in step.
      key: 'search-card-design',
      values: { standard: 'standard', 'total-first': 'total-first' },
    },
  } satisfies TypedFlag<SearchCardValue>,
};

export type FlagKey = keyof typeof FEATURE_FLAGS;
export type FlagValue<K extends FlagKey> = (typeof FEATURE_FLAGS)[K]['values'][number];
