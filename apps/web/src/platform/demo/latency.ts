import { mulberry32 } from '@stopover/domain';

/**
 * SIMULATED latency. The demo answers from memory in well under a millisecond, which would hide
 * every loading state and make cancellation impossible to see. Each call waits a small,
 * deterministic delay instead: a fixed base per operation plus up to ±25 % from a seeded
 * generator, so a given page load always produces the same sequence. These delays are not
 * measurements of anything and are never reported as such.
 */
export type DemoOperation =
  | 'searchStays'
  | 'getStay'
  | 'checkAvailability'
  | 'createReservation'
  | 'cancelReservation'
  | 'listReservations'
  | 'track'
  | 'listEvents'
  | 'experiments'
  | 'metrics';

export const SIMULATED_BASE_LATENCY_MS: Readonly<Record<DemoOperation, number>> = {
  searchStays: 220,
  getStay: 120,
  checkAvailability: 160,
  createReservation: 380,
  cancelReservation: 260,
  listReservations: 120,
  track: 0,
  listEvents: 40,
  experiments: 40,
  metrics: 0,
};

/**
 * SIMULATED latency of an answer served from the demo's read cache (see `cache.ts`): a cache
 * hit skips the "database" work, so it is a fraction of the uncached time.
 */
export const SIMULATED_CACHE_HIT_LATENCY_MS: Readonly<Partial<Record<DemoOperation, number>>> = {
  searchStays: 30,
  getStay: 20,
};

export type LatencyModel = (operation: DemoOperation, cached?: boolean) => number;

export function createSimulatedLatency(
  seed = 0x5eed,
  base: Readonly<Record<DemoOperation, number>> = SIMULATED_BASE_LATENCY_MS,
  cachedBase: Readonly<Partial<Record<DemoOperation, number>>> = SIMULATED_CACHE_HIT_LATENCY_MS,
): LatencyModel {
  const next = mulberry32(seed);
  return (operation, cached = false) => {
    const ms = cached ? (cachedBase[operation] ?? base[operation]) : base[operation];
    return ms === 0 ? 0 : Math.round(ms * (0.75 + 0.5 * next()));
  };
}

/** No delay at all, for unit tests. */
export const noLatency: LatencyModel = () => 0;
