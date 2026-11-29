import type { ServiceContainer } from '@stopover/contracts';
import { newCallContext, withCallContext, type CallContext } from './call-context';
import type { AppConfig } from './config';
import { createDemoContainer, type DemoContainerOptions } from './demo';
import { createFaultInterceptor } from './faults/interceptor';
import { createHttpContainer } from './http';
import { policyFor } from './operations';
import { createResilienceInterceptor } from './resilience';
import { createTelemetryInterceptor } from './telemetry/interceptor';
import { createTelemetryRecorder, type TelemetryRecorder } from './telemetry/recorder';

export type ServiceName = keyof ServiceContainer;

export interface ServiceCall {
  service: ServiceName;
  method: string;
  /** The arguments as the caller passed them. */
  args: readonly unknown[];
  /** Shared by every interceptor and attempt of this call, and handed to the adapter. */
  context: CallContext;
}

/**
 * One function that sees every service call. `proceed()` runs the real call; pass replacement
 * arguments to change them (e.g. a composed AbortSignal). Interceptors compose like middleware,
 * outermost first. Telemetry, deadlines and retries, and fault injection live here; the
 * features never know it exists.
 */
export type ServiceInterceptor = (
  call: ServiceCall,
  proceed: (args?: readonly unknown[]) => Promise<unknown>,
) => Promise<unknown>;

function wrapService<T extends object>(
  service: ServiceName,
  implementation: T,
  interceptor: ServiceInterceptor,
): T {
  const wrapped: Record<string, unknown> = {};
  for (const method of Object.keys(implementation)) {
    const fn = (implementation as Record<string, unknown>)[method];
    if (typeof fn !== 'function') continue;
    const policy = policyFor(service, method);
    wrapped[method] = (...args: unknown[]) => {
      const context = newCallContext();
      return interceptor({ service, method, args, context }, (next = args) =>
        Promise.resolve(
          (fn as (...a: unknown[]) => unknown).apply(
            implementation,
            policy ? withCallContext(next, policy.optionsIndex, context) : [...next],
          ),
        ),
      );
    };
  }
  return wrapped as T;
}

/** Applies interceptors to every method of every service, first interceptor outermost. */
export function wrapContainer(
  container: ServiceContainer,
  interceptors: readonly ServiceInterceptor[],
): ServiceContainer {
  if (interceptors.length === 0) return container;
  const interceptor: ServiceInterceptor = (call, proceed) => {
    const run = (index: number, args: readonly unknown[]): Promise<unknown> => {
      const current = interceptors[index];
      if (!current) return proceed(args);
      return current({ ...call, args }, (next = args) => run(index + 1, next));
    };
    return run(0, call.args);
  };
  return {
    marketplace: wrapService('marketplace', container.marketplace, interceptor),
    reservations: wrapService('reservations', container.reservations, interceptor),
    events: wrapService('events', container.events, interceptor),
    experiments: wrapService('experiments', container.experiments, interceptor),
    metrics: wrapService('metrics', container.metrics, interceptor),
  };
}

/**
 * The production chain, outermost first:
 * 1. telemetry: times the call as the caller sees it, retries included;
 * 2. resilience: per-attempt deadlines and bounded retries;
 * 3. fault injection: innermost, so injected failures meet the same deadlines and retries as
 *    real ones.
 */
export function defaultInterceptors(
  telemetry: TelemetryRecorder,
  mode: AppConfig['mode'] = 'demo',
): ServiceInterceptor[] {
  return [
    createTelemetryInterceptor(telemetry),
    createResilienceInterceptor({ retryCancellation: mode === 'local' }),
    createFaultInterceptor(),
  ];
}

export interface CreatePlatformOptions {
  /** Replaces the default chain (tests). */
  interceptors?: readonly ServiceInterceptor[];
  telemetry?: TelemetryRecorder;
  demo?: DemoContainerOptions;
}

/** Where reservations and events are kept, for honest copy in the UI. */
export type StorageKind = 'indexeddb' | 'memory' | 'server';

export interface Platform {
  mode: AppConfig['mode'];
  services: ServiceContainer;
  storageKind(): Promise<StorageKind>;
}

/** Picks the adapter for the build's mode and wraps it. Created once per page load. */
export function createPlatform(config: AppConfig, options: CreatePlatformOptions = {}): Platform {
  const telemetry = options.telemetry ?? createTelemetryRecorder({ mode: config.mode });
  const interceptors = options.interceptors ?? defaultInterceptors(telemetry, config.mode);
  if (config.mode === 'local') {
    return {
      mode: 'local',
      services: wrapContainer(createHttpContainer(config.apiUrl, { telemetry }), interceptors),
      storageKind: () => Promise.resolve('server'),
    };
  }
  const demo = createDemoContainer({ ...options.demo, telemetry });
  return {
    mode: 'demo',
    services: wrapContainer(demo, interceptors),
    storageKind: () => demo.storageKind(),
  };
}
