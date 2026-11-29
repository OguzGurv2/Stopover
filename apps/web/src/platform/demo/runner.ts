import { ServiceError } from '@stopover/contracts';
import { anySignal, sleep } from '../abort';
import type { DemoOperation, LatencyModel } from './latency';

export const DEFAULT_TIMEOUT_MS: Readonly<Record<DemoOperation, number>> = {
  searchStays: 8_000,
  getStay: 8_000,
  checkAvailability: 8_000,
  createReservation: 10_000,
  cancelReservation: 10_000,
  listReservations: 8_000,
  track: 5_000,
  listEvents: 8_000,
  experiments: 5_000,
  metrics: 8_000,
};

export interface RunnerOptions {
  latency: LatencyModel;
  timeoutMs?: Partial<Record<DemoOperation, number>>;
}

/**
 * Runs one demo service call the way a network call behaves:
 * 1. the caller's signal and a per-operation deadline are combined into one signal;
 * 2. the simulated latency is waited out (abortable; shorter for a cache hit);
 * 3. `work` runs with the combined signal and should check it before writing anything;
 * 4. outcomes are normalised: caller abort → the signal's reason (AbortError), deadline →
 *    TIMEOUT, ServiceError → unchanged, anything else → INTERNAL.
 */
export function createRunner({ latency, timeoutMs = {} }: RunnerOptions) {
  return async function run<T>(
    operation: DemoOperation,
    callerSignal: AbortSignal | undefined,
    work: (signal: AbortSignal) => Promise<T> | T,
    { cached = false }: { cached?: boolean } = {},
  ): Promise<T> {
    const deadline = new AbortController();
    const limit = timeoutMs[operation] ?? DEFAULT_TIMEOUT_MS[operation];
    const timer = setTimeout(
      () =>
        deadline.abort(
          new ServiceError('TIMEOUT', `${operation} did not finish within ${limit} ms`, {
            details: { operation, timeoutMs: limit },
          }),
        ),
      limit,
    );
    const signal = anySignal([callerSignal, deadline.signal]);
    try {
      signal.throwIfAborted();
      const delay = latency(operation, cached);
      if (delay > 0) await sleep(delay, signal);
      const result = await work(signal);
      signal.throwIfAborted();
      return result;
    } catch (error) {
      if (callerSignal?.aborted) throw callerSignal.reason as Error;
      if (deadline.signal.aborted) throw deadline.signal.reason as Error;
      if (ServiceError.is(error)) throw error;
      throw new ServiceError('INTERNAL', `${operation} failed unexpectedly`, { cause: error });
    } finally {
      clearTimeout(timer);
    }
  };
}

export type DemoRunner = ReturnType<typeof createRunner>;
