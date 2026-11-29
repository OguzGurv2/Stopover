/** The platform's public surface for features. Features never import adapters directly. */
export { PlatformProvider, usePlatform, useServices } from './platform-context';
export type { Platform, StorageKind, ServiceInterceptor, ServiceCall } from './container';
export { useTrack, type TrackableEvent, type TrackOptions } from './track';
export {
  useExperiments,
  useFeatureFlag,
  useParticipantId,
  type ExperimentsSnapshot,
  type FeatureFlagState,
} from './experiments';
export { useToday } from './today';
export { getParticipantId } from './participant';
export { randomUuid } from './ids';
export { isAbortError } from './abort';
export { systemClock, type Clock } from './clock';
