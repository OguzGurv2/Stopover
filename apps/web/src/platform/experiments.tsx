'use client';

import {
  ServiceError,
  type ExperimentDefinition,
  type ServiceContainer,
} from '@stopover/contracts';
import {
  evaluateFlag,
  exposureEventId,
  FEATURE_FLAGS,
  type FlagDecision,
  type FlagKey,
  type FlagValue,
} from '@stopover/experimentation';
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { getParticipantId } from './participant';
import { useTrack } from './track';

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

const noSubscription = () => () => undefined;

/** The anonymous participant id, or null while pre-rendering (there is no visitor at build time). */
export function useParticipantId(): string | null {
  return useSyncExternalStore(
    noSubscription,
    () => getParticipantId(),
    () => null,
  );
}

/** Exposure event ids already sent from this page load; the store dedupes across loads too. */
const sentExposures = new Set<string>();

export interface FeatureFlagState<V extends string> {
  value: V;
  /**
   * False until the participant and the experiment status are known. Until then the value is the
   * default (the control) and no exposure can be logged.
   */
  ready: boolean;
  decision: FlagDecision<V> | null;
  /**
   * Call when the variant has actually been rendered. Logs the participant's exposure, at most
   * once per page load; repeats across reloads share one event id and are deduplicated.
   */
  logExposure: (surface: string) => void;
}

/**
 * Evaluates a flag from the static config for this participant. A failure to load experiments
 * serves the default, the same as a stopped experiment: the control experience, no exposure.
 */
export function useFeatureFlag<K extends FlagKey>(key: K): FeatureFlagState<FlagValue<K>> {
  const flag = FEATURE_FLAGS[key];
  const experiments = useExperiments();
  const participantId = useParticipantId();
  const track = useTrack();
  const ready = experiments.status === 'ready' && participantId !== null;

  const decision = useMemo(
    () =>
      ready && participantId
        ? (evaluateFlag(flag, experiments.definitions, participantId) as FlagDecision<FlagValue<K>>)
        : null,
    [ready, flag, experiments.definitions, participantId],
  );

  const logExposure = useCallback(
    (surface: string) => {
      const exposure = decision?.exposure;
      if (!exposure || !participantId) return;
      const eventId = exposureEventId(
        participantId,
        exposure.experimentKey,
        exposure.variantKey,
        exposure.runStartedAt,
      );
      if (sentExposures.has(eventId)) return;
      sentExposures.add(eventId);
      track(
        {
          type: 'experiment_exposure',
          properties: {
            experimentKey: exposure.experimentKey,
            variantKey: exposure.variantKey,
            surface,
          },
        },
        { eventId },
      );
    },
    [decision, participantId, track],
  );

  return {
    value: decision?.value ?? flag.defaultValue,
    ready,
    decision,
    logExposure,
  };
}

/** Test hook: forget which exposures this page load has sent. */
export function resetSentExposures(): void {
  sentExposures.clear();
}
