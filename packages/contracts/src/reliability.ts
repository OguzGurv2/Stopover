import { z } from 'zod';
import { errorCodeSchema } from './errors.js';

/**
 * Where a reliability number came from. Never mixed in one figure:
 * - `measured-browser`: timed in this browser around calls to whatever backend the build uses
 *   (in the demo, the in-browser simulated backend, so these are not service benchmarks)
 * - `measured-local-api`: timed by the local NestJS API itself (Phase 5)
 * - `simulated`: produced by the seeded history generator, not measured at all
 */
export const METRIC_SOURCES = ['measured-browser', 'measured-local-api', 'simulated'] as const;
export const metricSourceSchema = z.enum(METRIC_SOURCES);
export type MetricSource = z.infer<typeof metricSourceSchema>;

/** The services the reliability dashboard reports on. */
export const RELIABILITY_SERVICES = [
  'search',
  'stay-details',
  'availability',
  'reservations',
] as const;
export const reliabilityServiceSchema = z.enum(RELIABILITY_SERVICES);
export type ReliabilityService = z.infer<typeof reliabilityServiceSchema>;

/** Service calls that are measured, named after the contract methods. */
export const MEASURED_OPERATIONS = [
  'searchStays',
  'getStay',
  'checkAvailability',
  'createReservation',
  'cancelReservation',
  'listReservations',
] as const;
export const measuredOperationSchema = z.enum(MEASURED_OPERATIONS);
export type MeasuredOperation = z.infer<typeof measuredOperationSchema>;

export const OPERATION_SERVICE: Readonly<Record<MeasuredOperation, ReliabilityService>> = {
  searchStays: 'search',
  getStay: 'stay-details',
  checkAvailability: 'availability',
  createReservation: 'reservations',
  cancelReservation: 'reservations',
  listReservations: 'reservations',
};

/**
 * Failure scenarios that can be switched on for this browser (fault injection). A request record
 * lists the ones that were active while it ran, so injected failures are never mistaken for
 * organic ones.
 */
export const FAULT_SCENARIOS = [
  'latency',
  'cache-miss',
  'outage',
  'partial',
  'timeout',
  'conflict',
] as const;
export const faultScenarioSchema = z.enum(FAULT_SCENARIOS);
export type FaultScenario = z.infer<typeof faultScenarioSchema>;

/** `ok`: resolved. `error`: rejected with a `ServiceError`. `aborted`: cancelled by the caller. */
export const REQUEST_OUTCOMES = ['ok', 'error', 'aborted'] as const;
export const requestOutcomeSchema = z.enum(REQUEST_OUTCOMES);
export type RequestOutcome = z.infer<typeof requestOutcomeSchema>;

/** `bypass`: the cache was skipped on purpose (the forced cache-miss scenario). */
export const CACHE_STATUSES = ['hit', 'miss', 'bypass'] as const;
export const cacheStatusSchema = z.enum(CACHE_STATUSES);
export type CacheStatus = z.infer<typeof cacheStatusSchema>;

/**
 * One measured call as the caller experienced it. Retries happen inside a call: `attempts`
 * counts them and `retriedOn` lists the error of every attempt that was retried, so a call
 * that failed once and then succeeded is one good request, made with two attempts.
 */
export const requestRecordSchema = z.strictObject({
  /** Sortable by time: base-36 start time, then a per-page counter and random suffix. */
  id: z.string().min(1).max(64),
  operation: measuredOperationSchema,
  /** Epoch milliseconds. */
  startedAt: z.int().min(0),
  durationMs: z.number().min(0),
  outcome: requestOutcomeSchema,
  /** The final error, null when the call resolved or was aborted. */
  errorCode: errorCodeSchema.nullable(),
  /** Cache status of the final attempt; null for operations that are never cached. */
  cache: cacheStatusSchema.nullable(),
  attempts: z.int().min(1).max(10),
  retriedOn: z.array(errorCodeSchema).max(9),
  faults: z.array(faultScenarioSchema),
  source: z.literal('measured-browser').or(z.literal('measured-local-api')),
});
export type RequestRecord = z.infer<typeof requestRecordSchema>;

const countSchema = z.int().min(0);
const errorCountsSchema = z.partialRecord(errorCodeSchema, countSchema);
export type ErrorCounts = z.infer<typeof errorCountsSchema>;

/** Latency of good requests (the latency SLI's population), nearest-rank percentiles. */
export const latencySummarySchema = z.strictObject({
  p50: z.number().min(0).nullable(),
  p95: z.number().min(0).nullable(),
  p99: z.number().min(0).nullable(),
  max: z.number().min(0).nullable(),
});
export type LatencySummary = z.infer<typeof latencySummarySchema>;

/**
 * Counts for one service over a span of time. Classification (`@stopover/domain`
 * `classifyOutcome`): `aborted` calls are not valid events; `UNAVAILABLE`, `INTERNAL` and
 * `TIMEOUT` are bad; every other outcome, including answers such as `NOT_AVAILABLE`, is good.
 */
export const serviceMetricsSchema = z.strictObject({
  /** Every recorded call, aborted ones included. */
  requests: countSchema,
  aborted: countSchema,
  /** `requests − aborted`: the SLI denominator. */
  valid: countSchema,
  good: countSchema,
  bad: countSchema,
  /** Good requests that finished within the service's latency threshold. */
  fastGood: countSchema,
  timeouts: countSchema,
  /** Final error code of every call that rejected, whether it counts against the SLO or not. */
  errorsByCode: errorCountsSchema,
  cacheHits: countSchema,
  cacheMisses: countSchema,
  cacheBypassed: countSchema,
  /** Attempts including retries; `attempts / requests` is the retry amplification. */
  attempts: countSchema,
  latencyMs: latencySummarySchema,
});
export type ServiceMetrics = z.infer<typeof serviceMetricsSchema>;

export const metricsBucketSchema = serviceMetricsSchema.extend({
  /** Epoch milliseconds, a multiple of the snapshot's `bucketMs`. */
  start: z.int().min(0),
});
export type MetricsBucket = z.infer<typeof metricsBucketSchema>;

export const serviceSnapshotSchema = z.strictObject({
  service: reliabilityServiceSchema,
  /** The latency SLI's threshold: a good request is fast when it took at most this long. */
  latencyThresholdMs: z.int().positive(),
  totals: serviceMetricsSchema,
  /** Buckets with at least one request, oldest first. Empty buckets are omitted. */
  buckets: z.array(metricsBucketSchema),
});
export type ServiceSnapshot = z.infer<typeof serviceSnapshotSchema>;

/** How percentiles are computed from a sample (`@stopover/domain` `percentile`). */
export const PERCENTILE_METHODS = ['nearest-rank', 'linear'] as const;
export type PercentileMethod = (typeof PERCENTILE_METHODS)[number];

/**
 * Where a snapshot's percentiles come from: computed from measured durations, or (simulated
 * history only) read off the latency model's quantiles, which no request ever had.
 */
export const snapshotPercentileSchema = z.enum([...PERCENTILE_METHODS, 'model-quantile']);

/** What the reliability dashboard reads, in every mode, for every source. Times in epoch ms. */
export const reliabilitySnapshotSchema = z.strictObject({
  source: metricSourceSchema,
  generatedAt: z.int().min(0),
  /** The requested span, `[from, to)`. */
  from: z.int().min(0),
  to: z.int().min(0),
  bucketMs: z.int().positive(),
  percentileMethod: snapshotPercentileSchema,
  /** First and last request actually inside the span; null when there were none. */
  firstRequestAt: z.int().min(0).nullable(),
  lastRequestAt: z.int().min(0).nullable(),
  services: z.array(serviceSnapshotSchema),
  /** Final error codes of reservation creation: a business metric beside the SLO. */
  reservationFailures: errorCountsSchema,
});
export type ReliabilitySnapshot = z.infer<typeof reliabilitySnapshotSchema>;

export const reliabilitySnapshotQuerySchema = z
  .strictObject({
    source: z.enum(['measured-browser', 'measured-local-api']),
    from: z.int().min(0),
    to: z.int().min(0),
    bucketMs: z.int().min(1_000).max(86_400_000),
  })
  .refine((q) => q.from < q.to, { message: '`from` must be before `to`', path: ['from'] });
export type ReliabilitySnapshotQuery = z.infer<typeof reliabilitySnapshotQuerySchema>;

/**
 * The latency SLI's threshold per service. Stay details and availability have an SLI but no
 * objective: they are measured and shown, nothing is promised.
 */
export const LATENCY_THRESHOLD_MS: Readonly<Record<ReliabilityService, number>> = {
  search: 400,
  'stay-details': 400,
  availability: 400,
  reservations: 1_000,
};

export interface SloDefinition {
  service: ReliabilityService;
  /** Share of valid requests that must be good. */
  availabilityTarget: number;
  /** Share of good requests that must finish within `latencyThresholdMs`. */
  latencyTarget: number;
  latencyThresholdMs: number;
  windowDays: number;
}

/** The example objectives the owner approved; target and window are editable on the dashboard. */
export const DEFAULT_SLOS: readonly SloDefinition[] = [
  {
    service: 'search',
    availabilityTarget: 0.995,
    latencyTarget: 0.95,
    latencyThresholdMs: LATENCY_THRESHOLD_MS.search,
    windowDays: 28,
  },
  {
    service: 'reservations',
    availabilityTarget: 0.999,
    latencyTarget: 0.99,
    latencyThresholdMs: LATENCY_THRESHOLD_MS.reservations,
    windowDays: 28,
  },
];
