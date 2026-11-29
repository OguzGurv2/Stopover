import { describe, expect, it } from 'vitest';
import {
  experimentDefinitionSchema,
  featureFlagSchema,
  productEventSchema,
  type ExperimentDefinition,
} from './index.js';

const experiment: ExperimentDefinition = {
  key: 'search-card-design',
  name: 'Search card design',
  hypothesis: 'A clearer total price and cancellation line increases reservations.',
  status: 'draft',
  trafficAllocationBps: 10_000,
  variants: [
    { key: 'control', name: 'A', description: 'Standard card', weightBps: 5_000, isControl: true },
    {
      key: 'treatment',
      name: 'B',
      description: 'Total-first card',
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
    sampleSizePerVariant: 10_000,
  },
  salt: 'search-card-design-v1',
  startedAt: null,
  stoppedAt: null,
};

describe('experimentDefinitionSchema', () => {
  it('accepts a valid two-variant experiment', () => {
    expect(experimentDefinitionSchema.safeParse(experiment).success).toBe(true);
  });

  it('rejects weights that do not sum to 10 000 bps', () => {
    const bad = {
      ...experiment,
      variants: [experiment.variants[0]!, { ...experiment.variants[1]!, weightBps: 4_999 }],
    };
    expect(experimentDefinitionSchema.safeParse(bad).success).toBe(false);
  });

  it('requires exactly one control and unique keys', () => {
    const twoControls = {
      ...experiment,
      variants: experiment.variants.map((v) => ({ ...v, isControl: true })),
    };
    expect(experimentDefinitionSchema.safeParse(twoControls).success).toBe(false);
    const dupKeys = {
      ...experiment,
      variants: experiment.variants.map((v) => ({ ...v, key: 'same' })),
    };
    expect(experimentDefinitionSchema.safeParse(dupKeys).success).toBe(false);
  });

  it('rejects a plan whose target rate would reach 100 %', () => {
    const bad = {
      ...experiment,
      plan: { ...experiment.plan, baselineRate: 0.95, minimumDetectableEffect: 0.05 },
    };
    expect(experimentDefinitionSchema.safeParse(bad).success).toBe(false);
  });
});

describe('featureFlagSchema', () => {
  const flag = {
    key: 'search-card',
    description: 'Search result card design',
    values: ['standard', 'total-first'],
    defaultValue: 'standard',
    experiment: {
      key: 'search-card-design',
      values: { control: 'standard', treatment: 'total-first' },
    },
  };

  it('accepts a flag backed by an experiment', () => {
    expect(featureFlagSchema.safeParse(flag).success).toBe(true);
  });

  it('rejects a default or mapped value the flag does not declare', () => {
    expect(featureFlagSchema.safeParse({ ...flag, defaultValue: 'compact' }).success).toBe(false);
    const unknownValue = {
      ...flag,
      experiment: { ...flag.experiment, values: { control: 'standard', treatment: 'compact' } },
    };
    expect(featureFlagSchema.safeParse(unknownValue).success).toBe(false);
  });
});

describe('productEventSchema', () => {
  const base = {
    eventId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
    participantId: '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
    occurredAt: '2026-11-28T10:00:00.000Z',
  };

  it('discriminates on type and requires a source', () => {
    const event = {
      ...base,
      source: 'demo-interaction',
      type: 'stay_viewed',
      properties: { accommodationId: 'lis-003', resultPosition: 2 },
    };
    expect(productEventSchema.parse(event).type).toBe('stay_viewed');
    const { source: _source, ...withoutSource } = event;
    expect(productEventSchema.safeParse(withoutSource).success).toBe(false);
  });

  it('rejects properties that belong to another event type', () => {
    const event = {
      ...base,
      source: 'simulated',
      type: 'reservation_cancelled',
      properties: { accommodationId: 'lis-003', resultPosition: 2 },
    };
    expect(productEventSchema.safeParse(event).success).toBe(false);
  });
});
