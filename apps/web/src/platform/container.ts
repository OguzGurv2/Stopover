import type { ServiceContainer } from '@stopover/contracts';
import type { AppConfig } from './config';
import { createDemoContainer, type DemoContainerOptions } from './demo';
import { createHttpContainer } from './http';

export type ServiceName = keyof ServiceContainer;

export interface ServiceCall {
  service: ServiceName;
  method: string;
  /** The arguments as the caller passed them. */
  args: readonly unknown[];
}

/**
 * One function that sees every service call. `proceed()` runs the real call; pass replacement
 * arguments to change them (e.g. a composed AbortSignal). Interceptors compose like middleware,
 * outermost first. This is the seam later phases use for telemetry and fault injection; the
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
    wrapped[method] = (...args: unknown[]) =>
      interceptor({ service, method, args }, (next = args) =>
        Promise.resolve((fn as (...a: unknown[]) => unknown).apply(implementation, [...next])),
      );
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
  };
}

export interface CreatePlatformOptions {
  interceptors?: readonly ServiceInterceptor[];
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
  if (config.mode === 'local') {
    return {
      mode: 'local',
      services: wrapContainer(createHttpContainer(config.apiUrl), options.interceptors ?? []),
      storageKind: () => Promise.resolve('server'),
    };
  }
  const demo = createDemoContainer(options.demo);
  return {
    mode: 'demo',
    services: wrapContainer(demo, options.interceptors ?? []),
    storageKind: () => demo.storageKind(),
  };
}
