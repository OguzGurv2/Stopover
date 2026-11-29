/** In a module of its own: the fault-injection gate on every page needs only this list. */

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
export type FaultScenario = (typeof FAULT_SCENARIOS)[number];
