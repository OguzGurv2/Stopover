import type { ErrorCode, RequestOutcome } from '@stopover/contracts';

/**
 * The error codes that count against an availability SLO: the system failed to answer.
 *
 * Every other code is the service answering correctly: `NOT_AVAILABLE` (sold out),
 * `RESERVATION_CONFLICT` (lost a race), `PRICE_CHANGED`, `VALIDATION_FAILED`,
 * `IDEMPOTENCY_KEY_REUSED` and `NOT_FOUND` are good events. Counting them as failures would
 * page someone because guests picked sold-out dates; they are tracked as business metrics.
 */
export const BAD_EVENT_CODES: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'UNAVAILABLE',
  'INTERNAL',
  'TIMEOUT',
]);

/** `excluded` events are not valid: they are in neither the numerator nor the denominator. */
export type EventClass = 'good' | 'bad' | 'excluded';

/**
 * Classifies one measured call for the SLIs.
 *
 * A call the caller aborted (the guest typed a new query, left the page, pressed stop) is
 * excluded: the service was never given the chance to answer, so it is neither good nor bad.
 * Caveat: a guest who leaves because a request was slow is also excluded; a stricter SLI would
 * count an abort after the latency threshold as bad. A deadline is not an abort: it is
 * `TIMEOUT`, which is bad.
 */
export function classifyOutcome(outcome: RequestOutcome, errorCode: ErrorCode | null): EventClass {
  if (outcome === 'aborted') return 'excluded';
  if (outcome === 'ok') return 'good';
  return errorCode !== null && BAD_EVENT_CODES.has(errorCode) ? 'bad' : 'good';
}
