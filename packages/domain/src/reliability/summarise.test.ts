import {
  reliabilitySnapshotSchema,
  type ErrorCode,
  type MeasuredOperation,
  type RequestRecord,
} from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { summariseRequests } from './summarise.js';

let seq = 0;
function record(
  operation: MeasuredOperation,
  startedAt: number,
  durationMs: number,
  outcome: RequestRecord['outcome'] = 'ok',
  errorCode: ErrorCode | null = null,
  extra: Partial<RequestRecord> = {},
): RequestRecord {
  return {
    id: `r${seq++}`,
    operation,
    startedAt,
    durationMs,
    outcome,
    errorCode,
    cache: null,
    attempts: 1,
    retriedOn: [],
    faults: [],
    source: 'measured-browser',
    ...extra,
  };
}

const T0 = 1_700_000_000_000; // a multiple of 5 000
const options = {
  source: 'measured-browser' as const,
  from: T0,
  to: T0 + 60_000,
  bucketMs: 5_000,
  generatedAt: T0 + 60_000,
};

describe('summariseRequests', () => {
  it('classifies outcomes the owner way and keeps aborted calls out of the SLI', () => {
    const snapshot = summariseRequests(
      [
        record('searchStays', T0, 120),
        record('searchStays', T0 + 1, 900),
        record('searchStays', T0 + 2, 50, 'error', 'VALIDATION_FAILED'),
        record('searchStays', T0 + 3, 2500, 'error', 'TIMEOUT'),
        record('searchStays', T0 + 4, 30, 'error', 'UNAVAILABLE'),
        record('searchStays', T0 + 5, 80, 'aborted'),
      ],
      options,
    );
    expect(reliabilitySnapshotSchema.parse(snapshot)).toEqual(snapshot);
    const search = snapshot.services.find((s) => s.service === 'search')!;
    expect(search.totals).toMatchObject({
      requests: 6,
      aborted: 1,
      valid: 5,
      good: 3, // two answers and one VALIDATION_FAILED
      bad: 2,
      fastGood: 2, // 120 ms and 50 ms are within 400 ms; 900 ms is not
      timeouts: 1,
      errorsByCode: { VALIDATION_FAILED: 1, TIMEOUT: 1, UNAVAILABLE: 1 },
    });
  });

  it('computes nearest-rank percentiles over good requests only', () => {
    const durations = Array.from({ length: 20 }, (_, i) => (i + 1) * 10); // 10..200
    const records = durations.map((d, i) => record('getStay', T0 + i, d));
    records.push(record('getStay', T0 + 50, 9_999, 'error', 'TIMEOUT'));
    const snapshot = summariseRequests(records, options);
    const details = snapshot.services.find((s) => s.service === 'stay-details')!;
    expect(details.totals.latencyMs).toEqual({ p50: 100, p95: 190, p99: 200, max: 200 });
    expect(snapshot.percentileMethod).toBe('nearest-rank');
  });

  it('counts cache outcomes, attempts and reservation failures by code', () => {
    const snapshot = summariseRequests(
      [
        record('searchStays', T0, 20, 'ok', null, { cache: 'hit' }),
        record('searchStays', T0, 200, 'ok', null, {
          cache: 'miss',
          attempts: 3,
          retriedOn: ['TIMEOUT', 'UNAVAILABLE'],
        }),
        record('searchStays', T0, 210, 'ok', null, { cache: 'bypass' }),
        record('createReservation', T0, 400, 'error', 'RESERVATION_CONFLICT'),
        record('createReservation', T0, 400, 'error', 'NOT_AVAILABLE'),
        record('cancelReservation', T0, 400, 'error', 'NOT_FOUND'),
      ],
      options,
    );
    const search = snapshot.services.find((s) => s.service === 'search')!.totals;
    expect([search.cacheHits, search.cacheMisses, search.cacheBypassed]).toEqual([1, 1, 1]);
    expect(search.attempts).toBe(5);
    // Only reservation creation feeds the business metric; both answers are still good events.
    expect(snapshot.reservationFailures).toEqual({ RESERVATION_CONFLICT: 1, NOT_AVAILABLE: 1 });
    const reservations = snapshot.services.find((s) => s.service === 'reservations')!.totals;
    expect(reservations.good).toBe(3);
    expect(reservations.bad).toBe(0);
  });

  it('applies each service its own latency threshold (1 s for reservations)', () => {
    const snapshot = summariseRequests(
      [record('createReservation', T0, 900), record('searchStays', T0, 900)],
      options,
    );
    const by = (s: string) => snapshot.services.find((x) => x.service === s)!;
    expect(by('reservations').totals.fastGood).toBe(1);
    expect(by('search').totals.fastGood).toBe(0);
    expect(by('reservations').latencyThresholdMs).toBe(1_000);
  });

  it('buckets by aligned start time, omits empty buckets and ignores records outside the span', () => {
    const snapshot = summariseRequests(
      [
        record('checkAvailability', T0 - 1, 100),
        record('checkAvailability', T0 + 4_999, 100),
        record('checkAvailability', T0 + 20_000, 100),
        record('checkAvailability', T0 + 20_001, 100, 'error', 'INTERNAL'),
        record('checkAvailability', T0 + 60_000, 100),
      ],
      options,
    );
    const availability = snapshot.services.find((s) => s.service === 'availability')!;
    expect(availability.buckets.map((b) => [b.start - T0, b.valid, b.bad])).toEqual([
      [0, 1, 0],
      [20_000, 2, 1],
    ]);
    expect(availability.totals.requests).toBe(3);
    expect(snapshot.firstRequestAt).toBe(T0 + 4_999);
    expect(snapshot.lastRequestAt).toBe(T0 + 20_001);
  });

  it('always lists all four services, with no percentiles when nothing was measured', () => {
    const snapshot = summariseRequests([], options);
    expect(snapshot.services.map((s) => s.service)).toEqual([
      'search',
      'stay-details',
      'availability',
      'reservations',
    ]);
    expect(snapshot.services[0]!.totals.latencyMs.p99).toBeNull();
    expect(snapshot.firstRequestAt).toBeNull();
  });

  it('rejects an empty span', () => {
    expect(() => summariseRequests([], { ...options, to: options.from })).toThrow(RangeError);
  });
});
