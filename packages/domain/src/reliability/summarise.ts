import {
  LATENCY_THRESHOLD_MS,
  OPERATION_SERVICE,
  RELIABILITY_SERVICES,
  type ErrorCounts,
  type MetricSource,
  type MetricsBucket,
  type ReliabilityService,
  type ReliabilitySnapshot,
  type RequestRecord,
  type ServiceMetrics,
} from '@stopover/contracts';
import { classifyOutcome } from './outcomes.js';
import { percentiles } from './percentile.js';

export interface SummariseOptions {
  source: MetricSource;
  /** Span `[from, to)` in epoch ms. Records outside it are ignored. */
  from: number;
  to: number;
  bucketMs: number;
  generatedAt: number;
  latencyThresholdMs?: Readonly<Record<ReliabilityService, number>>;
}

/** Running counts plus the latencies of good requests, for the percentiles. */
interface Accumulator {
  metrics: Omit<ServiceMetrics, 'latencyMs'>;
  goodDurations: number[];
}

function emptyAccumulator(): Accumulator {
  return {
    metrics: {
      requests: 0,
      aborted: 0,
      valid: 0,
      good: 0,
      bad: 0,
      fastGood: 0,
      timeouts: 0,
      errorsByCode: {},
      cacheHits: 0,
      cacheMisses: 0,
      cacheBypassed: 0,
      attempts: 0,
    },
    goodDurations: [],
  };
}

function add(acc: Accumulator, record: RequestRecord, thresholdMs: number): void {
  const m = acc.metrics;
  m.requests++;
  m.attempts += record.attempts;
  if (record.cache === 'hit') m.cacheHits++;
  else if (record.cache === 'miss') m.cacheMisses++;
  else if (record.cache === 'bypass') m.cacheBypassed++;
  if (record.errorCode !== null) {
    m.errorsByCode[record.errorCode] = (m.errorsByCode[record.errorCode] ?? 0) + 1;
    if (record.errorCode === 'TIMEOUT') m.timeouts++;
  }
  const kind = classifyOutcome(record.outcome, record.errorCode);
  if (kind === 'excluded') {
    m.aborted++;
    return;
  }
  m.valid++;
  if (kind === 'bad') {
    m.bad++;
    return;
  }
  m.good++;
  acc.goodDurations.push(record.durationMs);
  if (record.durationMs <= thresholdMs) m.fastGood++;
}

function finish(acc: Accumulator): ServiceMetrics {
  const [p50, p95, p99, max] = percentiles(acc.goodDurations, [50, 95, 99, 100]);
  return {
    ...acc.metrics,
    latencyMs: { p50: p50 ?? null, p95: p95 ?? null, p99: p99 ?? null, max: max ?? null },
  };
}

/**
 * Turns measured request records into the snapshot the dashboard reads: totals and time buckets
 * per service, nearest-rank latency percentiles of good requests, and reservation failures by
 * code. The API (Phase 5) summarises its own request log with the same function.
 */
export function summariseRequests(
  records: readonly RequestRecord[],
  {
    source,
    from,
    to,
    bucketMs,
    generatedAt,
    latencyThresholdMs = LATENCY_THRESHOLD_MS,
  }: SummariseOptions,
): ReliabilitySnapshot {
  if (!(bucketMs > 0) || !(to > from)) throw new RangeError('Invalid snapshot span or bucket');
  const totals = new Map<ReliabilityService, Accumulator>();
  const buckets = new Map<ReliabilityService, Map<number, Accumulator>>();
  for (const service of RELIABILITY_SERVICES) {
    totals.set(service, emptyAccumulator());
    buckets.set(service, new Map());
  }
  const reservationFailures: ErrorCounts = {};
  let firstRequestAt: number | null = null;
  let lastRequestAt: number | null = null;

  for (const record of records) {
    if (record.startedAt < from || record.startedAt >= to) continue;
    const service = OPERATION_SERVICE[record.operation];
    const threshold = latencyThresholdMs[service];
    add(totals.get(service)!, record, threshold);
    const start = Math.floor(record.startedAt / bucketMs) * bucketMs;
    const serviceBuckets = buckets.get(service)!;
    let bucket = serviceBuckets.get(start);
    if (!bucket) serviceBuckets.set(start, (bucket = emptyAccumulator()));
    add(bucket, record, threshold);
    if (record.operation === 'createReservation' && record.errorCode !== null) {
      reservationFailures[record.errorCode] = (reservationFailures[record.errorCode] ?? 0) + 1;
    }
    firstRequestAt =
      firstRequestAt === null ? record.startedAt : Math.min(firstRequestAt, record.startedAt);
    lastRequestAt =
      lastRequestAt === null ? record.startedAt : Math.max(lastRequestAt, record.startedAt);
  }

  return {
    source,
    generatedAt,
    from,
    to,
    bucketMs,
    percentileMethod: 'nearest-rank',
    firstRequestAt,
    lastRequestAt,
    services: RELIABILITY_SERVICES.map((service) => ({
      service,
      latencyThresholdMs: latencyThresholdMs[service],
      totals: finish(totals.get(service)!),
      buckets: [...buckets.get(service)!.entries()]
        .sort(([a], [b]) => a - b)
        .map(([start, acc]): MetricsBucket => ({ start, ...finish(acc) })),
    })),
    reservationFailures,
  };
}
