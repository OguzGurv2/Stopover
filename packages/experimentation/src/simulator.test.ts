import { productEventSchema } from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { analyseExperiment } from './analysis/analyse.js';
import { accountedFor } from './analysis/participants.js';
import { SEARCH_CARD_EXPERIMENT } from './config.js';
import { cumulativeLooks, peekingFalsePositiveRate } from './peeking.js';
import { simulate, type SimulationConfig } from './simulator.js';

const A = { search: 0.6, view: 0.5, reserve: 0.134, cancel: 0.15 };
const B = { search: 0.6, view: 0.52, reserve: 0.155, cancel: 0.16 };

function config(overrides: Partial<SimulationConfig> = {}): SimulationConfig {
  return {
    seed: 7,
    visitors: 4_000,
    trafficAllocationBps: 10_000,
    probabilities: { standard: A, 'total-first': B },
    ...overrides,
  };
}

describe('simulate', () => {
  it('is deterministic for a seed and different for another', () => {
    const one = simulate(SEARCH_CARD_EXPERIMENT, config());
    const again = simulate(SEARCH_CARD_EXPERIMENT, config());
    const other = simulate(SEARCH_CARD_EXPERIMENT, config({ seed: 8 }));
    expect(again.events).toEqual(one.events);
    expect(other.events[0]!.participantId).not.toBe(one.events[0]!.participantId);
  });

  it('produces only schema-valid events labelled simulated (so the dashboard may skip validation)', () => {
    const { events } = simulate(
      SEARCH_CARD_EXPERIMENT,
      config({
        duplicateShare: 0.05,
        crossoverShare: 0.05,
        lostExposures: { variantKey: 'total-first', share: 0.1 },
      }),
    );
    for (const event of events) {
      expect(productEventSchema.safeParse(event).error).toBeUndefined();
      expect(event.source).toBe('simulated');
    }
    const validated = analyseExperiment(SEARCH_CARD_EXPERIMENT, events, { source: 'simulated' });
    const trusted = analyseExperiment(SEARCH_CARD_EXPERIMENT, events, {
      source: 'simulated',
      validate: false,
    });
    expect(trusted.accounting).toEqual(validated.accounting);
    expect(trusted.variants).toEqual(validated.variants);
  });

  it('assigns with the real hash and respects the traffic allocation', () => {
    const result = simulate(SEARCH_CARD_EXPERIMENT, config({ trafficAllocationBps: 2_500 }));
    expect(result.truth.enrolled / result.truth.visitors).toBeCloseTo(0.25, 1);
    const analysis = analyseExperiment(result.definition, result.events, {
      source: 'simulated',
      validate: false,
    });
    // Visitors outside the allocation still search: their events have no exposure.
    expect(analysis.accounting.withoutExposure).toBeGreaterThan(result.truth.visitors * 0.7);
    expect(analysis.plan.observedTotal).toBe(result.truth.enrolled);
  });

  it('accounts for every simulated event', () => {
    const result = simulate(SEARCH_CARD_EXPERIMENT, config({ duplicateShare: 0.02 }));
    const analysis = analyseExperiment(result.definition, result.events, {
      source: 'simulated',
      validate: false,
    });
    expect(accountedFor(analysis.accounting)).toBe(result.events.length);
    expect(analysis.accounting.duplicates).toBe(result.truth.duplicatedEvents);
    // One pre-exposure search per enrolled visitor, one repeated exposure per refined search.
    expect(analysis.accounting.beforeExposure).toBe(result.truth.enrolled);
    expect(analysis.accounting.repeatedExposures).toBeGreaterThan(0);
  });

  it('an injected loss of B exposures is caught by the SRM check', () => {
    const healthy = simulate(SEARCH_CARD_EXPERIMENT, config({ visitors: 10_000 }));
    const broken = simulate(
      SEARCH_CARD_EXPERIMENT,
      config({ visitors: 10_000, lostExposures: { variantKey: 'total-first', share: 0.08 } }),
    );
    const ok = analyseExperiment(healthy.definition, healthy.events, { source: 'simulated' });
    const bad = analyseExperiment(broken.definition, broken.events, { source: 'simulated' });
    expect(ok.srm).toMatchObject({ checked: true, mismatch: false });
    expect(bad.srm).toMatchObject({ checked: true, mismatch: true });
    expect(bad.readiness.reasons.some((r) => r.startsWith('Sample ratio mismatch'))).toBe(true);
    // The lost participants' later events arrive without an exposure and are excluded.
    expect(bad.accounting.withoutExposure).toBeGreaterThan(ok.accounting.withoutExposure);
  });

  it('injected crossovers are excluded and reported', () => {
    const result = simulate(SEARCH_CARD_EXPERIMENT, config({ crossoverShare: 0.03 }));
    const analysis = analyseExperiment(result.definition, result.events, { source: 'simulated' });
    expect(analysis.inconsistentParticipants).toBe(result.truth.crossoverParticipants);
    expect(analysis.readiness.warnings[0]).toMatch(/exposed to more than one variant/);
  });

  it('simulated events are excluded when analysing demo interactions', () => {
    const result = simulate(SEARCH_CARD_EXPERIMENT, config({ visitors: 200 }));
    const analysis = analyseExperiment(result.definition, result.events, {
      source: 'demo-interaction',
    });
    expect(analysis.accounting.otherSource).toBe(result.events.length);
    expect(analysis.participants).toEqual([]);
  });

  it('rejects invalid configs', () => {
    expect(() => simulate(SEARCH_CARD_EXPERIMENT, config({ visitors: -1 }))).toThrow(RangeError);
    expect(() =>
      simulate(SEARCH_CARD_EXPERIMENT, config({ probabilities: { standard: A } })),
    ).toThrow(RangeError);
    expect(() =>
      simulate(
        SEARCH_CARD_EXPERIMENT,
        config({ probabilities: { standard: A, 'total-first': { ...B, view: 1.2 } } }),
      ),
    ).toThrow(RangeError);
    expect(() =>
      simulate(SEARCH_CARD_EXPERIMENT, config({ weightsBps: { standard: 6_000 } })),
    ).toThrow(RangeError);
  });
});

describe('peeking', () => {
  it('builds cumulative looks that end at the full sample and mark the planned sample', () => {
    const result = simulate(SEARCH_CARD_EXPERIMENT, config({ visitors: 22_000 }));
    const analysis = analyseExperiment(result.definition, result.events, {
      source: 'simulated',
      validate: false,
    });
    const view = cumulativeLooks(
      result.definition,
      analysis.participants,
      'reservation-conversion',
      20,
    );
    expect(view.looks).toHaveLength(20);
    expect(view.looks.at(-1)!.participants).toBe(analysis.participants.length);
    expect(view.plannedTotal).toBe(20_634);
    expect(view.plannedAt).not.toBeNull();
    const final = analysis.comparisons.find((c) => c.role === 'primary')!;
    expect(view.looks.at(-1)!.pValue).toEqual(
      final.test.defined ? { defined: true, value: final.test.value.pValue } : expect.anything(),
    );
  });

  it('A/A: stopping at the first p < 0.05 of 20 looks is far more often wrong than one look', () => {
    const result = peekingFalsePositiveRate({
      seed: 1,
      runs: 300,
      participants: 4_000,
      rate: 0.1,
      looks: 20,
      alpha: 0.05,
    });
    expect(result.finalLook).toBeGreaterThan(0.02);
    expect(result.finalLook).toBeLessThan(0.09);
    expect(result.anyLook).toBeGreaterThan(2.5 * result.finalLook);
  });
});
