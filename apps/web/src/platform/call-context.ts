import type { CacheStatus, ErrorCode, FaultScenario } from '@stopover/contracts';

/**
 * Per-call state shared by the interceptors and the adapter, like request headers going in and
 * response headers coming back. Created once per logical call by `wrapContainer`; retries share
 * it. Platform-internal: it travels on the options object under a symbol key, so contracts and
 * features never see it.
 */
export interface CallContext {
  /** Request hint (fault injection): skip the cache for this call. */
  bypassCache?: boolean;
  /** Reported by the adapter for the latest attempt. */
  cache?: CacheStatus;
  /** Attempts made so far, including the first. */
  attempts: number;
  /** Error code of every attempt that was retried. */
  retriedOn: ErrorCode[];
  /** Failure scenarios active when the call started. */
  faults: FaultScenario[];
}

const CALL_CONTEXT = Symbol.for('stopover.call-context');

export function newCallContext(): CallContext {
  return { attempts: 0, retriedOn: [], faults: [] };
}

/** Returns `args` with the context attached to the options object at `index`. */
export function withCallContext(
  args: readonly unknown[],
  index: number,
  context: CallContext,
): unknown[] {
  const next = [...args];
  const options: unknown = next[index];
  next[index] = { ...(typeof options === 'object' ? options : {}), [CALL_CONTEXT]: context };
  return next;
}

/** The context an adapter received, if the call came through the platform. */
export function callContextOf(options: unknown): CallContext | undefined {
  if (typeof options !== 'object' || options === null) return undefined;
  return (options as Record<symbol, CallContext | undefined>)[CALL_CONTEXT];
}
