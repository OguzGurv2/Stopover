import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SLOS,
  LATENCY_THRESHOLD_MS,
  MEASURED_OPERATIONS,
  OPERATION_SERVICE,
  RELIABILITY_SERVICES,
} from './reliability-constants.js';
import { reliabilitySnapshotQuerySchema, requestRecordSchema } from './reliability.js';

const record = {
  id: 'lq1x2c3-1-ab',
  operation: 'searchStays',
  startedAt: 1_700_000_000_000,
  durationMs: 212.4,
  outcome: 'error',
  errorCode: 'TIMEOUT',
  cache: 'miss',
  attempts: 3,
  retriedOn: ['TIMEOUT', 'TIMEOUT'],
  faults: ['timeout'],
  source: 'measured-browser',
};

describe('reliability contracts', () => {
  it('maps every measured operation to a dashboard service', () => {
    for (const operation of MEASURED_OPERATIONS) {
      expect(RELIABILITY_SERVICES).toContain(OPERATION_SERVICE[operation]);
    }
  });

  it('keeps the approved objectives in step with the SLI thresholds', () => {
    expect(DEFAULT_SLOS.map((s) => [s.service, s.availabilityTarget, s.latencyTarget])).toEqual([
      ['search', 0.995, 0.95],
      ['reservations', 0.999, 0.99],
    ]);
    for (const slo of DEFAULT_SLOS) {
      expect(slo.latencyThresholdMs).toBe(LATENCY_THRESHOLD_MS[slo.service]);
      expect(slo.windowDays).toBe(28);
    }
  });

  it('accepts a well-formed request record and rejects a simulated one', () => {
    expect(requestRecordSchema.parse(record)).toEqual(record);
    expect(requestRecordSchema.safeParse({ ...record, source: 'simulated' }).success).toBe(false);
    expect(requestRecordSchema.safeParse({ ...record, attempts: 0 }).success).toBe(false);
    expect(requestRecordSchema.safeParse({ ...record, extra: true }).success).toBe(false);
  });

  it('only serves measured sources and needs a non-empty span', () => {
    const query = { source: 'measured-browser', from: 1, to: 2, bucketMs: 5_000 };
    expect(reliabilitySnapshotQuerySchema.safeParse(query).success).toBe(true);
    expect(reliabilitySnapshotQuerySchema.safeParse({ ...query, from: 2 }).success).toBe(false);
    expect(
      reliabilitySnapshotQuerySchema.safeParse({ ...query, source: 'simulated' }).success,
    ).toBe(false);
  });
});
