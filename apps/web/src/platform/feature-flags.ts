'use client';

import {
  evaluateFlag,
  exposureEventId,
  FEATURE_FLAGS,
  type FlagDecision,
  type FlagKey,
  type FlagValue,
} from '@stopover/experimentation';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useExperiments } from './experiments';
import { getParticipantId } from './participant';
import { useTrack } from './track';

/**
 * Flag evaluation and exposure logging. Kept apart from the experiment context so that only
 * pages that read a flag carry the assignment code.
 */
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
