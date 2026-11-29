import { mulberry32 } from '@stopover/domain';
import { ServiceError, type CallOptions, type MeasuredOperation } from '@stopover/contracts';
import { sleep } from '../abort';
import type { ServiceCall } from '../container';
import type { CallPolicy } from '../operations';
import { parseFaultConfig, type TimeoutScope } from './config';

/**
 * FAULT INJECTION, loaded only while a failure scenario is on. Runs innermost, once per
 * attempt, so retries and deadlines outside it react exactly as they would to a real failure.
 * Random draws come from a generator seeded by the config, one draw per decision in call
 * order, so the same sequence of calls fails the same way every time.
 */
export interface Injector {
  inject(
    call: ServiceCall,
    policy: CallPolicy,
    raw: string,
    proceed: (args?: readonly unknown[]) => Promise<unknown>,
  ): Promise<unknown>;
}

/** Longest an injected hang lasts if nothing aborts it (every measured call has a deadline). */
const MAX_HANG_MS = 60_000;

const READS: ReadonlySet<MeasuredOperation> = new Set([
  'searchStays',
  'getStay',
  'checkAvailability',
  'listReservations',
]);

function inTimeoutScope(operation: MeasuredOperation, scope: TimeoutScope): boolean {
  if (operation === 'createReservation') return scope !== 'reads';
  return READS.has(operation) && scope !== 'booking';
}

export function createInjector(random?: () => number): Injector {
  let stream: { seed: number; next: () => number } | null = null;
  const draw = (seed: number): number => {
    if (random) return random();
    if (stream?.seed !== seed) stream = { seed, next: mulberry32(seed) };
    return stream.next();
  };

  return {
    async inject(call, policy, raw, proceed) {
      const { seed, settings } = parseFaultConfig(raw);
      const operation = policy.operation;
      const signal = (call.args[policy.optionsIndex] as CallOptions | undefined)?.signal;

      if (settings.outage.enabled) {
        await sleep(30, signal); // a refused connection still takes a moment
        throw new ServiceError('UNAVAILABLE', 'The service is not responding (simulated outage).', {
          details: { simulated: 'outage' },
        });
      }

      if (settings.latency.enabled) {
        const { addMs, jitterMs } = settings.latency;
        const delay = Math.max(0, addMs + (draw(seed) * 2 - 1) * jitterMs);
        if (delay > 0) await sleep(delay, signal);
      }

      if (settings.partial.enabled) {
        const rate =
          operation === 'getStay'
            ? settings.partial.reviewsRate
            : operation === 'checkAvailability'
              ? settings.partial.availabilityRate
              : 0;
        if (rate > 0 && draw(seed) < rate) {
          throw new ServiceError(
            'UNAVAILABLE',
            operation === 'getStay'
              ? 'The review service is not responding (simulated partial failure).'
              : 'The availability service is not responding (simulated partial failure).',
            { details: { simulated: 'partial' } },
          );
        }
      }

      if (
        settings.conflict.enabled &&
        operation === 'createReservation' &&
        draw(seed) < settings.conflict.rate
      ) {
        throw new ServiceError(
          'RESERVATION_CONFLICT',
          'Another reservation took the last unit while this one was being made (simulated conflict).',
          { details: { simulated: 'conflict' } },
        );
      }

      if (settings['cache-miss'].enabled && policy.cacheable) call.context.bypassCache = true;

      if (
        settings.timeout.enabled &&
        inTimeoutScope(operation, settings.timeout.scope) &&
        draw(seed) < settings.timeout.rate
      ) {
        if (operation === 'createReservation') {
          // The request reaches the backend and the reservation is saved; only the answer is
          // lost. This is the case idempotency keys exist for: a retry must find this
          // reservation, not make a second one.
          await proceed().catch(() => undefined);
        }
        await sleep(MAX_HANG_MS, signal); // ends when the attempt's deadline aborts it
        throw new ServiceError('TIMEOUT', 'No answer (simulated timeout).');
      }

      return proceed();
    },
  };
}
