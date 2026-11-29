import {
  ServiceError,
  type CallOptions,
  type ExperimentDefinition,
  type ServiceContainer,
} from '@stopover/contracts';
import { systemClock, type Clock } from '../clock';
import { randomUuid } from '../ids';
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

  const targets: { [S in keyof ServiceContainer]: () => Promise<ServiceContainer[S]> } = {
    marketplace: async () => (await services()).marketplace,
    reservations: async () => (await services()).reservations,
    events: async () => (await services()).events,
    experiments: experimentService,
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
        return run(operation, callOptions?.signal, async (signal) => {
          const target = (await targets[service]()) as unknown as Record<
            string,
            (...a: unknown[]) => Promise<unknown>
          >;
          const forwarded = [...args];
          forwarded[optionsIndex] = { ...callOptions, signal };
          return target[method]!(...forwarded);
        });
      };
    }
    return methods as unknown as ServiceContainer[S];
  }

  return {
    marketplace: facade('marketplace'),
    reservations: facade('reservations'),
    events: facade('events'),
    experiments: facade('experiments'),
    storageKind: async () => (await services()).storageKind(),
  };
}
