import type { MeasuredOperation, ServiceContainer } from '@stopover/contracts';

/**
 * The calls the platform measures, protects with deadlines and retries, and can inject faults
 * into: the marketplace and reservation services. Events, experiments and metrics pass through
 * untouched, so the dashboards keep working while a failure scenario is on.
 */
export type RetryPolicy =
  /** Safe to repeat as is: reads. */
  | 'idempotent'
  /** Safe to repeat only because every attempt carries the same idempotency key. */
  | 'same-idempotency-key'
  | 'never';

export interface CallPolicy {
  operation: MeasuredOperation;
  /** Position of the options argument (with the caller's signal) in the method's arguments. */
  optionsIndex: number;
  /** Deadline for one attempt, composed with the caller's signal. */
  deadlineMs: number;
  retry: RetryPolicy;
  /** Reads the demo can answer from its cache. */
  cacheable?: boolean;
}

type CallKey = {
  [S in keyof ServiceContainer]: `${S & string}.${keyof ServiceContainer[S] & string}`;
}[keyof ServiceContainer];

/**
 * Deadlines are per attempt. With two retries and full-jitter backoff (at most 400 and 800 ms)
 * the longest a read can take is 3 × 2.5 s + 1.2 s = 8.7 s, a reservation 3 × 4 s + 1.2 s.
 * `cancelReservation` is idempotent by contract, but the approved policy retries only reads and
 * reservation creation, so it is not retried.
 */
export const CALL_POLICIES: Partial<Record<CallKey, CallPolicy>> = {
  'marketplace.searchStays': {
    operation: 'searchStays',
    optionsIndex: 1,
    deadlineMs: 2_500,
    retry: 'idempotent',
    cacheable: true,
  },
  'marketplace.getStay': {
    operation: 'getStay',
    optionsIndex: 1,
    deadlineMs: 2_500,
    retry: 'idempotent',
    cacheable: true,
  },
  'marketplace.checkAvailability': {
    operation: 'checkAvailability',
    optionsIndex: 1,
    deadlineMs: 2_500,
    retry: 'idempotent',
  },
  'reservations.createReservation': {
    operation: 'createReservation',
    optionsIndex: 1,
    deadlineMs: 4_000,
    retry: 'same-idempotency-key',
  },
  'reservations.cancelReservation': {
    operation: 'cancelReservation',
    optionsIndex: 1,
    deadlineMs: 4_000,
    retry: 'never',
  },
  'reservations.listReservations': {
    operation: 'listReservations',
    optionsIndex: 1,
    deadlineMs: 2_500,
    retry: 'idempotent',
  },
};

export function policyFor(service: string, method: string): CallPolicy | undefined {
  return CALL_POLICIES[`${service}.${method}` as CallKey];
}
