/** The platform's public surface for features. Features never import adapters directly. */
export { PlatformProvider, usePlatform, useServices } from './platform-context';
export type { Platform, StorageKind, ServiceInterceptor, ServiceCall } from './container';
export { useTrack, type TrackableEvent, type TrackOptions } from './track';
export { useExperiments, type ExperimentsSnapshot } from './experiments';
export { useFeatureFlag, useParticipantId, type FeatureFlagState } from './feature-flags';
export { useToday } from './today';
export { getParticipantId } from './participant';
export { randomUuid } from './ids';
export { isAbortError } from './abort';
export { systemClock, type Clock } from './clock';
export { useActiveFaults } from './faults/active';
export { useFaultConfig, saveFaultConfig, turnOffFaults } from './faults/hooks';
export {
  FAULT_PRESETS,
  SCENARIO_LABELS,
  DEFAULT_FAULT_SETTINGS,
  applyPreset,
  allOff,
  type FaultConfig,
  type FaultSettings,
  type FaultPreset,
  type TimeoutScope,
} from './faults/config';
export { CALL_POLICIES, type CallPolicy } from './operations';
export { RETRY_DEFAULTS } from './resilience';
export { SIMULATED_BASE_LATENCY_MS, SIMULATED_CACHE_HIT_LATENCY_MS } from './demo/latency';
export { CACHE_TTL_MS } from './demo/cache';
