import {
  serializeSearchQuery,
  ServiceError,
  type CallOptions,
  type ExperimentDefinition,
  type Reservation,
  type SearchQuery,
  type ServiceContainer,
} from '@stopover/contracts';
import { callContextOf } from '../call-context';
import { systemClock, type Clock } from '../clock';
import { randomUuid } from '../ids';
import { createBrowserMetrics } from '../metrics';
import { createTelemetryRecorder, type TelemetryRecorder } from '../telemetry/recorder';
import { CACHE_CHANNEL, CACHE_TTL_MS, createReadCache, type ReadCache } from './cache';
import { createSimulatedLatency, type DemoOperation, type LatencyModel } from './latency';
import { loadReviews, memoRetry } from './load';
import { createRunner } from './runner';
import type { DemoStore } from './store';

export type { DemoStore } from './store';
export { createSimulatedLatency, noLatency, SIMULATED_BASE_LATENCY_MS } from './latency';

import type * as Experiments from './experiments';
import type * as Implementation from './implementation';

type ImplementationModule = typeof Implementation;
type ExperimentsModule = typeof Experiments;

export interface DemoContainerOptions {
  clock?: Clock;
  latency?: LatencyModel;
  timeoutMs?: Partial<Record<DemoOperation, number>>;
  /** Defaults to IndexedDB with an in-memory fallback. */
  openStore?: () => Promise<DemoStore>;
  /** Loads the implementation chunk (domain logic, catalog, storage). Injectable for tests. */
  loadImplementation?: () => Promise<ImplementationModule>;
  loadReviews?: typeof loadReviews;
  /** Loads the experiment service chunk (static config + stored overrides). */
  loadExperiments?: () => Promise<ExperimentsModule>;
  /** Replaces the static experiment config (tests). */
  experimentDefinitions?: readonly ExperimentDefinition[];
  newId?: () => string;
  /** The emulated read cache; `false` turns it off. Defaults to one per container. */
  cache?: ReadCache | false;
  /** Browser telemetry the metrics service reads. Defaults to an empty in-memory recorder. */
  telemetry?: TelemetryRecorder;
}

/** Reports which storage the demo ended up with, so the UI can warn about the memory fallback. */
export interface DemoStorageInfo {
  storageKind(): Promise<DemoStore['kind']>;
}

/**
 * Every method: which simulated operation it is, and how many arguments come before its
 * options object (the options, with the caller's signal, are always last).
 */
const METHODS = {
  metrics: {
    getReliabilitySnapshot: ['metrics', 1],
    clearMeasurements: ['metrics', 1],
  },
  marketplace: {
    searchStays: ['searchStays', 1],
    getStay: ['getStay', 1],
    checkAvailability: ['checkAvailability', 1],
  },
  reservations: {
    createReservation: ['createReservation', 1],
    cancelReservation: ['cancelReservation', 1],
    listReservations: ['listReservations', 1],
  },
  events: { track: ['track', 1], list: ['listEvents', 1] },
  experiments: {
    listExperiments: ['experiments', 0],
    getExperimentStatus: ['experiments', 1],
    setExperimentStatus: ['experiments', 1],
  },
} as const satisfies {
  [S in keyof ServiceContainer]: Record<
    keyof ServiceContainer[S],
    readonly [DemoOperation, number]
  >;
};

const defaultLoad = () => import('./implementation');
const defaultLoadExperiments = () => import('./experiments');

function chunkUnavailable(what: string) {
  return (error: unknown): never => {
    throw ServiceError.is(error)
      ? error
      : new ServiceError(
          'UNAVAILABLE',
          `Could not load ${what}. Check your connection and try again.`,
          {
            cause: error,
          },
        );
  };
}

/**
 * The public demo's services: `@stopover/domain` running in the browser over the committed
 * catalog, with reservations and events in IndexedDB.
 *
 * This module is the thin, always-loaded facade. The work happens in `./implementation`, which
 * is fetched (with the domain logic and the search catalog) on the first call; reviews are a
 * second chunk fetched only by `getStay`; experiments are a third (`./experiments`, the static
 * config and stored start/stop overrides), so reading a flag never downloads the catalog. Every
 * call goes through the runner: simulated latency, a per-operation deadline, caller
 * cancellation and typed errors.
 *
 * Search pages and stay details are answered from an emulated server-side cache when they can
 * be (`cache.ts`); reservations invalidate the search pages they make stale, in this tab and,
 * through a BroadcastChannel, in the others.
 */
export function createDemoContainer(
  options: DemoContainerOptions = {},
): ServiceContainer & DemoStorageInfo {
  const run = createRunner({
    latency: options.latency ?? createSimulatedLatency(),
    timeoutMs: options.timeoutMs,
  });
  const load = memoRetry(() =>
    (options.loadImplementation ?? defaultLoad)().catch(chunkUnavailable('the stay catalog')),
  );
  const loadExperiments = memoRetry(() =>
    (options.loadExperiments ?? defaultLoadExperiments)().catch(
      chunkUnavailable('the experiment settings'),
    ),
  );

  let storePromise: Promise<DemoStore> | null = null;
  const store = () =>
    (storePromise ??=
      options.openStore?.() ?? import('./store').then((module) => module.openDemoStore()));

  let implementation: Promise<ReturnType<ImplementationModule['createDemoServices']>> | null = null;
  const services = () => {
    implementation ??= load().then((module) =>
      module.createDemoServices({
        clock: options.clock ?? systemClock,
        newId: options.newId ?? randomUuid,
        store,
        loadReviews: options.loadReviews ?? loadReviews,
      }),
    );
    // A failed chunk load must not stick: forget it so "Try again" loads again.
    implementation.catch(() => {
      implementation = null;
    });
    return implementation;
  };

  let experiments: Promise<ServiceContainer['experiments']> | null = null;
  const experimentService = () => {
    experiments ??= loadExperiments().then((module) =>
      module.createDemoExperimentService({
        clock: options.clock ?? systemClock,
        store,
        definitions: options.experimentDefinitions,
      }),
    );
    experiments.catch(() => {
      experiments = null;
    });
    return experiments;
  };

  const metrics = createBrowserMetrics({
    telemetry: options.telemetry ?? createTelemetryRecorder({ openStore: null }),
    localApiUnavailable:
      'Measurements from the local API are available in local mode (NEXT_PUBLIC_STOPOVER_MODE=local), which this public demo does not use.',
  });

  const targets: { [S in keyof ServiceContainer]: () => Promise<ServiceContainer[S]> } = {
    marketplace: async () => (await services()).marketplace,
    reservations: async () => (await services()).reservations,
    events: async () => (await services()).events,
    experiments: experimentService,
    metrics: () => Promise.resolve(metrics),
  };

  const cache = options.cache === false ? null : (options.cache ?? createReadCache());
  const channel =
    cache && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CACHE_CHANNEL) : null;
  if (cache && channel) {
    channel.onmessage = (event: MessageEvent<{ checkIn?: unknown; checkOut?: unknown }>) => {
      const { checkIn, checkOut } = event.data;
      if (typeof checkIn === 'string' && typeof checkOut === 'string') {
        cache.invalidateStay({ checkIn, checkOut });
      }
    };
  }
  const invalidate = (reservation: Reservation) => {
    const stay = { checkIn: reservation.checkIn, checkOut: reservation.checkOut };
    cache?.invalidateStay(stay);
    channel?.postMessage(stay);
  };

  /** The cache key and entry metadata of a cacheable read, or null. */
  const cacheable = (method: string, args: unknown[]) => {
    if (method === 'getStay' && typeof args[0] === 'string') {
      return { key: `stay:${args[0]}`, meta: { ttlMs: CACHE_TTL_MS.getStay } };
    }
    if (method === 'searchStays') {
      const query = args[0] as SearchQuery;
      try {
        // Results depend on today's date (what can be booked), so it is part of the key.
        const key = `search:${(options.clock ?? systemClock).today()}:${serializeSearchQuery(query).toString()}`;
        const stay =
          query.checkIn && query.checkOut
            ? { checkIn: query.checkIn, checkOut: query.checkOut }
            : undefined;
        return { key, meta: { ttlMs: CACHE_TTL_MS.searchStays, stay } };
      } catch {
        return null; // not a query we can key; let validation answer it
      }
    }
    return null;
  };

  function facade<S extends keyof ServiceContainer>(service: S): ServiceContainer[S] {
    const methods: Record<string, unknown> = {};
    const entries = Object.entries(METHODS[service]) as [
      string,
      readonly [DemoOperation, number],
    ][];
    for (const [method, [operation, optionsIndex]] of entries) {
      methods[method] = (...args: unknown[]) => {
        const callOptions = args[optionsIndex] as CallOptions | undefined;
        const work = async (signal: AbortSignal) => {
          const target = (await targets[service]()) as unknown as Record<
            string,
            (...a: unknown[]) => Promise<unknown>
          >;
          const forwarded = [...args];
          forwarded[optionsIndex] = { ...callOptions, signal };
          return target[method]!(...forwarded);
        };

        const entry = cache ? cacheable(method, args) : null;
        if (cache && entry) {
          const context = callContextOf(callOptions);
          const bypass = context?.bypassCache === true;
          const hit = bypass ? undefined : cache.get(entry.key);
          if (hit !== undefined) {
            if (context) context.cache = 'hit';
            return run(operation, callOptions?.signal, () => hit, { cached: true });
          }
          if (context) context.cache = bypass ? 'bypass' : 'miss';
          return run(operation, callOptions?.signal, work).then((result) => {
            if (!bypass) cache.set(entry.key, result, entry.meta);
            return result;
          });
        }

        const result = run(operation, callOptions?.signal, work);
        if (method === 'createReservation' || method === 'cancelReservation') {
          result.then(
            (reservation) => invalidate(reservation as Reservation),
            () => undefined,
          );
        }
        return result;
      };
    }
    return methods as unknown as ServiceContainer[S];
  }

  return {
    marketplace: facade('marketplace'),
    reservations: facade('reservations'),
    events: facade('events'),
    experiments: facade('experiments'),
    metrics: facade('metrics'),
    storageKind: async () => (await services()).storageKind(),
  };
}
