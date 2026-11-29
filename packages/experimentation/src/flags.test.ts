import {
  experimentDefinitionSchema,
  featureFlagSchema,
  type ExperimentDefinition,
} from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { assign } from './assignment.js';
import { EXPERIMENTS, SEARCH_CARD_EXPERIMENT } from './config.js';
import { FEATURE_FLAGS } from './flag-config.js';
import { exposureEventId, hashedUuid } from './exposure.js';
import { evaluateFlag, validateFlags } from './flags.js';

const flag = FEATURE_FLAGS['search-card'];
const B_PARTICIPANT = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d'; // variant bucket 5 951 → B

function withStatus(status: ExperimentDefinition['status']): ExperimentDefinition[] {
  return [{ ...SEARCH_CARD_EXPERIMENT, status }];
}

describe('static config', () => {
  it('every experiment and flag passes its contract schema', () => {
    for (const experiment of EXPERIMENTS) {
      expect(experimentDefinitionSchema.safeParse(experiment).error).toBeUndefined();
    }
    for (const f of Object.values(FEATURE_FLAGS)) {
      expect(featureFlagSchema.safeParse(f).error).toBeUndefined();
    }
  });

  it('flags resolve cleanly against the experiments', () => {
    expect(validateFlags(Object.values(FEATURE_FLAGS), EXPERIMENTS)).toEqual([]);
  });
});

describe('evaluateFlag', () => {
  it('serves the assigned variant while the experiment runs, with an exposure to log', () => {
    const decision = evaluateFlag(flag, withStatus('running'), B_PARTICIPANT);
    expect(decision).toMatchObject({
      value: 'total-first',
      reason: 'experiment',
      exposure: {
        experimentKey: 'search-card-design',
        variantKey: 'total-first',
        runStartedAt: SEARCH_CARD_EXPERIMENT.startedAt,
      },
    });
  });

  it('serves the control value and asks for no exposure when draft or stopped', () => {
    for (const status of ['draft', 'stopped'] as const) {
      const decision = evaluateFlag(flag, withStatus(status), B_PARTICIPANT);
      expect(decision).toMatchObject({
        value: 'standard',
        reason: 'experiment-not-running',
        exposure: null,
      });
    }
  });

  it('serves the default outside the traffic allocation', () => {
    const narrow = [{ ...SEARCH_CARD_EXPERIMENT, trafficAllocationBps: 1_000 }];
    const decision = evaluateFlag(flag, narrow, B_PARTICIPANT); // allocation bucket 1 400
    expect(decision).toMatchObject({ value: 'standard', reason: 'outside-traffic-allocation' });
    expect(decision.exposure).toBeNull();
  });

  it('fails safe to the default on configuration errors', () => {
    expect(evaluateFlag(flag, [], B_PARTICIPANT)).toMatchObject({
      value: 'standard',
      reason: 'experiment-missing',
      exposure: null,
    });
    const unmapped = { ...flag, experiment: { key: flag.experiment.key, values: {} } };
    expect(evaluateFlag(unmapped, withStatus('running'), B_PARTICIPANT)).toMatchObject({
      value: 'standard',
      reason: 'variant-unmapped',
      exposure: null,
    });
  });

  it('is the same decision as assignment for every participant', () => {
    for (let i = 0; i < 2_000; i++) {
      const id = hashedUuid(`flag-${i}`);
      const assignment = assign({ ...SEARCH_CARD_EXPERIMENT, status: 'running' }, id);
      const decision = evaluateFlag(flag, withStatus('running'), id);
      expect(decision.value).toBe(assignment.enrolled ? assignment.variantKey : 'standard');
    }
  });
});

describe('validateFlags', () => {
  it('reports unmapped variants, unknown experiments and a default that is not the control', () => {
    const broken = {
      ...flag,
      defaultValue: 'total-first' as const,
      experiment: { key: flag.experiment.key, values: { standard: 'standard' as const } },
    };
    expect(validateFlags([broken], EXPERIMENTS)).toEqual([
      'search-card: variant "total-first" has no value',
      "search-card: the default must be the control's value",
    ]);
    expect(
      validateFlags([{ ...flag, experiment: { key: 'nope', values: {} } }], EXPERIMENTS),
    ).toEqual(['search-card: experiment "nope" is not defined']);
  });
});

describe('exposureEventId', () => {
  it('is a stable version-8 UUID per participant, experiment, variant and run', () => {
    const run = '2026-11-29T00:00:00.000Z';
    const id = exposureEventId(B_PARTICIPANT, 'search-card-design', 'total-first', run);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(exposureEventId(B_PARTICIPANT, 'search-card-design', 'total-first', run)).toBe(id);
    expect(exposureEventId(B_PARTICIPANT, 'search-card-design', 'standard', run)).not.toBe(id);
    expect(exposureEventId(B_PARTICIPANT, 'other-test', 'total-first', run)).not.toBe(id);
    const restarted = '2026-12-02T09:00:00.000Z';
    expect(exposureEventId(B_PARTICIPANT, 'search-card-design', 'total-first', restarted)).not.toBe(
      id,
    );
  });

  it('does not collide across many participants', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50_000; i++) seen.add(exposureEventId(`p-${i}`, 'e', 'v', null));
    expect(seen.size).toBe(50_000);
  });
});
