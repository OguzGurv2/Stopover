/**
 * The reliability vocabulary as plain constants, kept apart from the zod schemas in
 * `reliability.ts` so code that runs on every page (telemetry, fault injection) can use them
 * without shipping the schemas.
 */

/**
 * Where a reliability number came from. Never mixed in one figure:
 * - `measured-browser`: timed in this browser around calls to whatever backend the build uses
 *   (in the demo, the in-browser simulated backend, so these are not service benchmarks)
 * - `measured-local-api`: timed by the local NestJS API itself (Phase 5)
 * - `simulated`: produced by the seeded history generator, not measured at all
 */
export const METRIC_SOURCES = ['measured-browser', 'measured-local-api', 'simulated'] as const;
export type MetricSource = (typeof METRIC_SOURCES)[number];

/** The services the reliability dashboard reports on. */
export const RELIABILITY_SERVICES = [
  'search',
  'stay-details',
  'availability',
  'reservations',
] as const;
export type ReliabilityService = (typeof RELIABILITY_SERVICES)[number];

/** Service calls that are measured, named after the contract methods. */
export const MEASURED_OPERATIONS = [
  'searchStays',
  'getStay',
  'checkAvailability',
  'createReservation',
  'cancelReservation',
  'listReservations',
] as const;
export type MeasuredOperation = (typeof MEASURED_OPERATIONS)[number];

export const OPERATION_SERVICE: Readonly<Record<MeasuredOperation, ReliabilityService>> = {
  searchStays: 'search',
  getStay: 'stay-details',
  checkAvailability: 'availability',
  createReservation: 'reservations',
  cancelReservation: 'reservations',
  listReservations: 'reservations',
};

/** `ok`: resolved. `error`: rejected with a `ServiceError`. `aborted`: cancelled by the caller. */
export const REQUEST_OUTCOMES = ['ok', 'error', 'aborted'] as const;
export type RequestOutcome = (typeof REQUEST_OUTCOMES)[number];

/** `bypass`: the cache was skipped on purpose (the forced cache-miss scenario). */
export const CACHE_STATUSES = ['hit', 'miss', 'bypass'] as const;
export type CacheStatus = (typeof CACHE_STATUSES)[number];

/** How percentiles are computed from a sample (`@stopover/domain` `percentile`). */
export const PERCENTILE_METHODS = ['nearest-rank', 'linear'] as const;
export type PercentileMethod = (typeof PERCENTILE_METHODS)[number];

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
