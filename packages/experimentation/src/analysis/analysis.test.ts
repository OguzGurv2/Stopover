import type { EventSource, ExperimentDefinition, ProductEvent } from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { SEARCH_CARD_EXPERIMENT } from '../config.js';
import { hashedUuid } from '../exposure.js';
import { analyseExperiment, plannedSampleSizes } from './analyse.js';
import { accountedFor, prepareExperimentData } from './participants.js';

const KEY = SEARCH_CARD_EXPERIMENT.key;
const T0 = Date.parse('2026-12-01T10:00:00.000Z');

let counter = 0;
function uuid(): string {
  return hashedUuid(`analysis-test-${counter++}`);
}

/** A small DSL for event streams: one participant, times in seconds after T0. */
function participant(source: EventSource = 'demo-interaction') {
  const id = uuid();
  const events: ProductEvent[] = [];
  const at = (s: number) => new Date(T0 + s * 1000).toISOString();
  const base = (s: number) => ({ eventId: uuid(), participantId: id, occurredAt: at(s), source });
  const api = {
    id,
    events,
    lastReservation: '',
    expose(s: number, variantKey: string, experimentKey = KEY) {
      events.push({
        ...base(s),
        type: 'experiment_exposure',
        properties: { experimentKey, variantKey, surface: 'search-results' },
      });
      return api;
    },
    search(s: number) {
      events.push({
        ...base(s),
        type: 'search_performed',
        properties: {
          destination: 'Lisbon',
          checkIn: null,
          checkOut: null,
          guests: 2,
          sort: 'recommended',
          filterCount: 0,
          resultCount: 12,
        },
      });
      return api;
    },
    view(s: number) {
      events.push({
        ...base(s),
        type: 'stay_viewed',
        properties: { accommodationId: 'lis-003', resultPosition: 1 },
      });
      return api;
    },
    reserve(s: number, reservationId = uuid()) {
      events.push({
        ...base(s),
        type: 'reservation_created',
        properties: {
          reservationId,
          accommodationId: 'lis-003',
          roomTypeId: 'lis-003-r1',
          nightCount: 2,
          totalCents: 31_000,
        },
      });
      api.lastReservation = reservationId;
      return api;
    },
    cancel(s: number, reservationId: string) {
      events.push({
        ...base(s),
        type: 'reservation_cancelled',
        properties: { reservationId, refundCents: 31_000 },
      });
      return api;
    },
  };
  return api;
}

function running(overrides: Partial<ExperimentDefinition> = {}): ExperimentDefinition {
  return { ...SEARCH_CARD_EXPERIMENT, status: 'running', ...overrides };
}

describe('prepareExperimentData', () => {
  it('counts a participant once, from their first exposure, whatever they do afterwards', () => {
    const p = participant()
      .search(-5) // the search that rendered the results: before the exposure
      .expose(0, 'total-first')
      .expose(30, 'total-first') // re-render
      .search(40)
      .view(60)
      .view(90);
    const r = p.reserve(120).lastReservation;
    p.reserve(130).cancel(86_400, r);
    const data = prepareExperimentData(running(), p.events, { source: 'demo-interaction' });
    expect(data.participants).toEqual([
      {
        participantId: p.id,
        variantKey: 'total-first',
        exposedAt: T0,
        searched: true,
        viewed: true,
        reserved: true,
        cancelled: true,
      },
    ]);
    // 9 events: 1 before exposure, 1 repeated exposure, 7 used (first exposure, search, two
    // views, two reservations, the cancellation).
    expect(data.accounting).toMatchObject({
      received: 9,
      beforeExposure: 1,
      repeatedExposures: 1,
      used: 7,
    });
    expect(accountedFor(data.accounting)).toBe(data.accounting.received);
  });

  it('dedupes by eventId: a redelivered event is counted once and reported', () => {
    const p = participant().expose(0, 'standard').view(10).reserve(20);
    const stream = [...p.events, { ...p.events[2]! }, { ...p.events[2]! }];
    const data = prepareExperimentData(running(), stream, { source: 'demo-interaction' });
    expect(data.accounting.duplicates).toBe(2);
    expect(data.participants[0]!.reserved).toBe(true);
    expect(accountedFor(data.accounting)).toBe(5);
  });

  it('excludes participants exposed to two variants and counts them', () => {
    const both = participant().expose(0, 'standard').expose(5, 'total-first').reserve(30);
    const clean = participant().expose(0, 'standard').reserve(30);
    const data = prepareExperimentData(running(), [...both.events, ...clean.events], {
      source: 'demo-interaction',
    });
    expect(data.participants.map((p) => p.participantId)).toEqual([clean.id]);
    expect(data.inconsistentParticipants).toBe(1);
    expect(data.accounting.inconsistent).toBe(3);
  });

  it('excludes exposures to unknown variants, and anyone who saw one', () => {
    const unknownOnly = participant().expose(0, 'compact').reserve(30);
    const mixed = participant().expose(0, 'standard').expose(10, 'compact').view(20);
    const data = prepareExperimentData(running(), [...unknownOnly.events, ...mixed.events], {
      source: 'demo-interaction',
    });
    expect(data.participants).toEqual([]);
    expect(data.unknownVariantParticipants).toBe(2);
    expect(data.inconsistentParticipants).toBe(1);
    expect(data.accounting).toMatchObject({
      unknownVariant: 2,
      inconsistent: 2,
      withoutExposure: 1,
    });
    expect(accountedFor(data.accounting)).toBe(5);
  });

  it('excludes events without an exposure, malformed events and other sources, and reports them', () => {
    const unexposed = participant().search(0).view(10).reserve(20);
    const simulated = participant('simulated').expose(0, 'standard').reserve(30);
    const exposed = participant().expose(0, 'standard');
    const malformed = [
      null,
      42,
      { type: 'stay_viewed' },
      { ...exposed.events[0]!, eventId: 'not-a-uuid' },
      { ...exposed.events[0]!, occurredAt: 'yesterday' },
      { ...exposed.events[0]!, extra: true },
    ];
    const otherExperiment = participant().expose(0, 'x', 'another-test');
    const data = prepareExperimentData(
      running(),
      [
        ...unexposed.events,
        ...simulated.events,
        ...exposed.events,
        ...malformed,
        ...otherExperiment.events,
      ],
      { source: 'demo-interaction' },
    );
    expect(data.accounting).toMatchObject({
      received: 13,
      malformed: 6,
      otherSource: 2,
      withoutExposure: 3,
      otherExperiment: 1,
      used: 1,
    });
    expect(accountedFor(data.accounting)).toBe(13);
  });

  it('ignores events after the experiment stopped, and cancellations of uncounted reservations', () => {
    const p = participant().reserve(-60);
    const early = p.lastReservation;
    p.expose(0, 'standard').cancel(100, early).view(200).view(5_000);
    const stopped = running({
      status: 'stopped',
      stoppedAt: new Date(T0 + 1_000_000).toISOString(),
    });
    const data = prepareExperimentData(stopped, p.events, { source: 'demo-interaction' });
    expect(data.accounting).toMatchObject({
      beforeExposure: 1,
      unmatchedCancellations: 1,
      afterStop: 1,
    });
    expect(data.participants[0]).toMatchObject({ viewed: true, reserved: false, cancelled: false });
  });

  it('counts only the current run: a restart leaves earlier exposures and behaviour behind', () => {
    const earlier = participant().expose(0, 'total-first').reserve(60);
    const restarted = running({ startedAt: new Date(T0 + 3_600_000).toISOString() });
    const again = participant().expose(4_000, 'standard').view(4_100);
    const data = prepareExperimentData(restarted, [...earlier.events, ...again.events], {
      source: 'demo-interaction',
    });
    expect(data.accounting.beforeStart).toBe(2);
    expect(data.participants.map((p) => p.participantId)).toEqual([again.id]);
  });

  it('treats an event at exactly the exposure time as after it', () => {
    const p = participant().expose(0, 'standard').reserve(0);
    const data = prepareExperimentData(running(), p.events, { source: 'demo-interaction' });
    expect(data.participants[0]!.reserved).toBe(true);
  });
});

/** n participants in a variant, of whom `reserved` reserve (and `cancelled` of those cancel). */
function cohort(variantKey: string, n: number, reserved: number, cancelled = 0): ProductEvent[] {
  const events: ProductEvent[] = [];
  for (let i = 0; i < n; i++) {
    const p = participant('simulated').expose(i, variantKey);
    if (i < reserved) {
      p.view(i + 10).reserve(i + 20);
      if (i < cancelled) p.cancel(i + 100_000, p.lastReservation);
    }
    events.push(...p.events);
  }
  return events;
}

describe('analyseExperiment', () => {
  const small = running({
    plan: { ...SEARCH_CARD_EXPERIMENT.plan, sampleSizePerVariant: 400 },
  });

  it('computes per-arm rates, the comparison and a decision-ready verdict at the planned sample', () => {
    const events = [...cohort('standard', 400, 40, 4), ...cohort('total-first', 400, 64, 8)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    const [a, b] = analysis.variants;
    expect(a!.metrics['reservation-conversion']).toMatchObject({ successes: 40, trials: 400 });
    expect(b!.metrics['reservation-conversion']).toMatchObject({ successes: 64, trials: 400 });
    expect(b!.metrics['cancellation-rate']).toMatchObject({ successes: 8, trials: 64 });
    expect(a!.funnel).toEqual({
      exposed: 400,
      searched: 0,
      viewed: 40,
      reserved: 40,
      cancelled: 4,
    });

    const primary = analysis.comparisons.find((c) => c.role === 'primary')!;
    expect(primary.difference).toEqual({ defined: true, value: 0.06 });
    expect(primary.relative.defined && primary.relative.value).toBeCloseTo(0.6, 12);
    expect(primary.significant).toEqual({ defined: true, value: true });
    expect(primary.validityIssues).toEqual([]);
    expect(analysis.srm).toMatchObject({ checked: true, mismatch: false });
    expect(analysis.plan).toMatchObject({ reached: true, plannedTotal: 800, observedTotal: 800 });
    expect(analysis.readiness.decisionReady).toBe(true);
    expect(analysis.readiness.reasons).toEqual([]);
    expect(analysis.readiness.warnings).toContain(
      'Secondary and guardrail metrics are not corrected for multiple comparisons; read their p-values as descriptive, not as separate findings.',
    );
  });

  it('is not decision-ready before the planned sample, even when "significant"', () => {
    const events = [...cohort('standard', 200, 10), ...cohort('total-first', 200, 40)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    const primary = analysis.comparisons.find((c) => c.role === 'primary')!;
    expect(primary.significant).toEqual({ defined: true, value: true });
    expect(analysis.readiness.decisionReady).toBe(false);
    expect(analysis.readiness.reasons).toEqual([
      'Planned sample not reached: A has 200 of 400, B has 200 of 400. Results before then are not decision-ready, however small the p-value.',
    ]);
  });

  it('calls a stop before the planned sample "stopped early"', () => {
    const events = [...cohort('standard', 300, 30), ...cohort('total-first', 300, 30)];
    const stopped = { ...small, status: 'stopped' as const, stoppedAt: '2027-01-01T00:00:00.000Z' };
    const analysis = analyseExperiment(stopped, events, { source: 'simulated' });
    expect(analysis.readiness.reasons[0]).toMatch(/^Stopped early: the experiment was stopped/);
  });

  it('blocks the decision on a sample ratio mismatch, whatever the uplift', () => {
    const events = [...cohort('standard', 500, 50), ...cohort('total-first', 400, 70)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    expect(analysis.srm).toMatchObject({ checked: true, mismatch: true });
    expect(analysis.readiness.decisionReady).toBe(false);
    expect(analysis.readiness.reasons.join(' ')).toMatch(
      /^Sample ratio mismatch: participants split 55\.6% \/ 44\.4% against a configured 50% \/ 50%/,
    );
  });

  it('handles zero conversions: rates and intervals exist, the test and relative uplift say why not', () => {
    const events = [...cohort('standard', 400, 0), ...cohort('total-first', 400, 0)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    const primary = analysis.comparisons.find((c) => c.role === 'primary')!;
    expect(analysis.variants[0]!.metrics['reservation-conversion'].rate).toEqual({
      defined: true,
      value: 0,
    });
    expect(analysis.variants[0]!.metrics['reservation-conversion'].interval).toMatchObject({
      defined: true,
      value: { lower: 0 },
    });
    expect(primary.test).toEqual({
      defined: false,
      reason: 'no participant converted in either arm',
    });
    expect(primary.relative).toMatchObject({ defined: false });
    expect(primary.significant.defined).toBe(false);
    // Guardrail has no reservers at all.
    const guardrail = analysis.comparisons.find((c) => c.role === 'guardrail')!;
    expect(guardrail.guardrail?.message).toBe(
      'Cannot be assessed yet: an arm has no participants.',
    );
    expect(analysis.readiness.reasons).toContain(
      'The primary test is undefined: no participant converted in either arm.',
    );
  });

  it('handles 100 % conversion without NaN', () => {
    const events = [...cohort('standard', 400, 400), ...cohort('total-first', 400, 400)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    const primary = analysis.comparisons.find((c) => c.role === 'primary')!;
    expect(primary.test).toEqual({
      defined: false,
      reason: 'every participant converted in both arms',
    });
    expect(primary.relative).toEqual({ defined: true, value: 0 });
    expect(JSON.stringify(analysis.comparisons)).not.toMatch(/NaN|Infinity|null,"upper"/);
  });

  it('reports normal-approximation problems as reasons when conversions are rare', () => {
    const events = [...cohort('standard', 400, 3), ...cohort('total-first', 400, 9)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    expect(analysis.readiness.reasons).toEqual([
      'Normal approximation not valid: A expects 6.0 conversions under the pooled rate; the normal approximation needs at least 10.',
      'Normal approximation not valid: B expects 6.0 conversions under the pooled rate; the normal approximation needs at least 10.',
    ]);
  });

  it('with no data says so instead of computing anything', () => {
    const analysis = analyseExperiment(running(), [], { source: 'demo-interaction' });
    expect(analysis.variants.every((v) => v.participants === 0)).toBe(true);
    expect(analysis.readiness.decisionReady).toBe(false);
    expect(analysis.readiness.reasons).toEqual([
      'Planned sample not reached: A has 0 of 10,317, B has 0 of 10,317. Results before then are not decision-ready, however small the p-value.',
      'The sample ratio could not be checked: no participants yet.',
      'The primary test is undefined: an arm has no participants.',
    ]);
    expect(analysis.plan.achievedPower).toMatchObject({ defined: false });
  });

  it('assesses the guardrail against its tolerance', () => {
    // Cancellation 10 % vs 40 % among reservers: clearly above the 2 pp tolerance.
    const events = [...cohort('standard', 400, 100, 10), ...cohort('total-first', 400, 100, 40)];
    const analysis = analyseExperiment(small, events, { source: 'simulated' });
    const guardrail = analysis.comparisons.find((c) => c.role === 'guardrail')!;
    expect(guardrail.guardrail).toMatchObject({
      maxIncrease: 0.02,
      status: { defined: true, value: 'breached' },
    });
  });
});

describe('plannedSampleSizes', () => {
  it('uses the stored plan for the configured 50/50 split', () => {
    expect(plannedSampleSizes(SEARCH_CARD_EXPERIMENT)).toEqual({
      standard: 10_317,
      'total-first': 10_317,
    });
  });

  it('recomputes for an unequal split', () => {
    const [a, b] = SEARCH_CARD_EXPERIMENT.variants;
    const unequal = {
      ...SEARCH_CARD_EXPERIMENT,
      variants: [
        { ...a!, weightBps: 3_333 },
        { ...b!, weightBps: 6_667 },
      ],
    };
    const planned = plannedSampleSizes(unequal);
    expect(planned.standard).toBeLessThan(10_317);
    expect(planned['total-first']).toBeGreaterThan(10_317);
    expect(planned.standard! + planned['total-first']!).toBeGreaterThan(2 * 10_317);
  });
});
