import { ServiceError, type RequestRecord } from '@stopover/contracts';
import { isAbortError } from '../abort';
import type { ServiceInterceptor } from '../container';
import { policyFor } from '../operations';
import type { TelemetryRecorder } from './recorder';

let sequence = 0;

/** Sortable by start time across tabs: base-36 epoch ms, then a counter and a random tail. */
function recordId(startedAt: number): string {
  sequence = (sequence + 1) % 1_679_616; // 36^4
  return `${startedAt.toString(36).padStart(9, '0')}-${sequence.toString(36).padStart(4, '0')}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Times every measured call as the caller experiences it (retries and backoff included) and
 * records the outcome. Outermost interceptor: it never changes arguments, results or errors,
 * and a failure to record is swallowed.
 */
export function createTelemetryInterceptor(
  recorder: TelemetryRecorder,
  now: () => number = () => performance.now(),
): ServiceInterceptor {
  return async (call, proceed) => {
    const policy = policyFor(call.service, call.method);
    if (!policy) return proceed();
    const startedAt = Date.now();
    const start = now();
    let outcome: RequestRecord['outcome'] = 'ok';
    let errorCode: RequestRecord['errorCode'] = null;
    try {
      return await proceed();
    } catch (error) {
      if (ServiceError.is(error)) {
        outcome = 'error';
        errorCode = error.code;
      } else if (isAbortError(error)) {
        outcome = 'aborted'; // the caller cancelled: not a valid event
      } else {
        outcome = 'error'; // adapters should never do this; count it as the bug it is
        errorCode = 'INTERNAL';
      }
      throw error;
    } finally {
      try {
        const context = call.context;
        recorder.record({
          id: recordId(startedAt),
          operation: policy.operation,
          startedAt,
          durationMs: Math.max(0, Math.round((now() - start) * 10) / 10),
          outcome,
          errorCode,
          cache: policy.cacheable ? (context.cache ?? null) : null,
          attempts: Math.max(1, context.attempts),
          retriedOn: context.retriedOn.slice(0, 9),
          faults: context.faults,
          source: 'measured-browser',
        });
      } catch {
        // Telemetry must never affect the call.
      }
    }
  };
}
