import { ServiceError, type CallOptions } from '@stopover/contracts';
import { sleep } from './abort';
import type { ServiceInterceptor } from './container';
import { policyFor, type CallPolicy } from './operations';

export interface ResilienceOptions {
  /** The local API makes cancellation safe to retry after a lost response. */
  retryCancellation?: boolean;
  /** Retries after the first attempt. The approved policy is 2. */
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Uniform [0, 1). Seeded in tests; `Math.random` in the browser. */
  random?: () => number;
  /** Overrides per-attempt deadlines (tests). */
  deadlineMs?: (policy: CallPolicy) => number;
}

export const RETRY_DEFAULTS = { maxRetries: 2, baseDelayMs: 200, maxDelayMs: 2_000 } as const;

/**
 * "Full jitter" backoff: a uniform delay in [0, min(cap, base × 2^retry)). Spreading retries
 * over the whole interval, rather than at fixed steps, keeps clients that failed together from
 * retrying together and hitting a recovering backend in synchronised waves.
 * Retry 1 waits up to 400 ms, retry 2 up to 800 ms.
 */
export function backoffDelayMs(
  retry: number,
  random: () => number,
  { baseDelayMs, maxDelayMs }: { baseDelayMs: number; maxDelayMs: number } = RETRY_DEFAULTS,
): number {
  return random() * Math.min(maxDelayMs, baseDelayMs * 2 ** retry);
}

/**
 * Deadlines and bounded retries for the measured calls (see `operations.ts`):
 *
 * - every attempt gets its own deadline, composed with the caller's signal: the adapter sees
 *   one signal that aborts on whichever comes first, and the attempt rejects with `TIMEOUT`
 *   when the deadline wins even if the adapter ignores the signal;
 * - only `TIMEOUT` and `UNAVAILABLE` are retried, and only for idempotent reads and for
 *   reservation creation, whose retries carry the same idempotency key (the arguments are
 *   passed through unchanged, so the key cannot change between attempts). Answers such as
 *   `NOT_AVAILABLE` or `RESERVATION_CONFLICT` are correct behaviour and never retried;
 * - the caller's abort stops everything at once, including a backoff wait, and is never
 *   retried or turned into an error.
 *
 * There is no circuit breaker (future work): during an outage every call still makes three
 * attempts, which is the cost of not tracking failure rates across calls.
 */
export function createResilienceInterceptor({
  retryCancellation = false,
  maxRetries = RETRY_DEFAULTS.maxRetries,
  baseDelayMs = RETRY_DEFAULTS.baseDelayMs,
  maxDelayMs = RETRY_DEFAULTS.maxDelayMs,
  random = Math.random,
  deadlineMs = (policy) => policy.deadlineMs,
}: ResilienceOptions = {}): ServiceInterceptor {
  return async (call, proceed) => {
    const policy = policyFor(call.service, call.method);
    if (!policy) return proceed();
    const options = call.args[policy.optionsIndex] as CallOptions | undefined;
    const callerSignal = options?.signal;
    const canRetry =
      policy.retry !== 'never' || (retryCancellation && policy.operation === 'cancelReservation');
    const retries = canRetry ? maxRetries : 0;
    const limit = deadlineMs(policy);

    for (let attempt = 0; ; attempt++) {
      callerSignal?.throwIfAborted();
      call.context.attempts = attempt + 1;
      try {
        return await attemptWithDeadline(policy, limit, callerSignal, (signal) => {
          const args = [...call.args];
          args[policy.optionsIndex] = { ...options, signal };
          return proceed(args);
        });
      } catch (error) {
        if (callerSignal?.aborted) throw callerSignal.reason as Error;
        if (!ServiceError.is(error) || !error.retryable || attempt >= retries) throw error;
        call.context.retriedOn.push(error.code);
        await sleep(backoffDelayMs(attempt + 1, random, { baseDelayMs, maxDelayMs }), callerSignal);
      }
    }
  };
}

function attemptWithDeadline(
  policy: CallPolicy,
  limit: number,
  callerSignal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<unknown>,
): Promise<unknown> {
  const controller = new AbortController();
  const timeout = new ServiceError('TIMEOUT', `No answer within ${limit / 1000} seconds.`, {
    details: { operation: policy.operation, timeoutMs: limit },
  });
  return new Promise((resolve, reject) => {
    const onCallerAbort = () => {
      controller.abort(callerSignal?.reason);
      reject(callerSignal?.reason as Error);
    };
    const timer = setTimeout(() => {
      controller.abort(timeout);
      reject(timeout);
    }, limit);
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
    run(controller.signal)
      .then(resolve, reject)
      .finally(() => {
        clearTimeout(timer);
        callerSignal?.removeEventListener('abort', onCallerAbort);
      });
  });
}
