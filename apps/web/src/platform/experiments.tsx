'use client';

import {
  ServiceError,
  type ExperimentDefinition,
  type ServiceContainer,
} from '@stopover/contracts';
import { createContext, use, useState, useSyncExternalStore, type ReactNode } from 'react';

export interface ExperimentsSnapshot {
  status: 'idle' | 'loading' | 'ready' | 'error';
  definitions: readonly ExperimentDefinition[];
  error: ServiceError | null;
}

interface ExperimentStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ExperimentsSnapshot;
  refresh: () => Promise<void>;
}

const IDLE: ExperimentsSnapshot = { status: 'idle', definitions: [], error: null };

/**
 * Experiment definitions (static config plus this browser's start/stop overrides), loaded once
 * per page load, and only when a component first asks for them: pages without flags never
 * request them.
 */
function createExperimentStore(services: ServiceContainer): ExperimentStore {
  let snapshot: ExperimentsSnapshot = IDLE;
  const listeners = new Set<() => void>();
  const set = (next: ExperimentsSnapshot) => {
    snapshot = next;
    for (const listener of listeners) listener();
  };
  const refresh = async () => {
    set({ ...snapshot, status: snapshot.status === 'ready' ? 'ready' : 'loading' });
    try {
      set({
        status: 'ready',
        definitions: await services.experiments.listExperiments(),
        error: null,
      });
    } catch (error) {
      set({
        status: 'error',
        definitions: [],
        error: ServiceError.is(error)
          ? error
          : new ServiceError('INTERNAL', 'Experiments could not be loaded', { cause: error }),
      });
    }
  };
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      if (snapshot.status === 'idle') void refresh();
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    refresh,
  };
}

const ExperimentContext = createContext<ExperimentStore | null>(null);

export function ExperimentProvider({
  services,
  children,
}: {
  services: ServiceContainer;
  children: ReactNode;
}) {
  const [store] = useState(() => createExperimentStore(services));
  return <ExperimentContext value={store}>{children}</ExperimentContext>;
}

function useExperimentStore(): ExperimentStore {
  const store = use(ExperimentContext);
  if (!store) throw new Error('Experiments are provided by <PlatformProvider>');
  return store;
}

export function useExperiments(): ExperimentsSnapshot & { refresh: () => Promise<void> } {
  const store = useExperimentStore();
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, () => IDLE);
  return { ...snapshot, refresh: store.refresh };
}
