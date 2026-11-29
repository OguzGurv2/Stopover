import {
  ServiceError,
  type ExperimentStatus,
  type ExperimentStatusInfo,
} from '@stopover/contracts';

export function transitionExperiment(
  current: ExperimentStatusInfo,
  target: ExperimentStatus,
  now: string,
): ExperimentStatusInfo {
  if (current.status === target) return current;
  if (target === 'running') {
    return { key: current.key, status: target, startedAt: now, stoppedAt: null };
  }
  if (target === 'stopped' && current.status === 'running') {
    return { ...current, status: target, stoppedAt: now };
  }
  throw new ServiceError(
    'VALIDATION_FAILED',
    target === 'stopped'
      ? 'Only a running experiment can be stopped'
      : 'A started experiment cannot go back to draft; define a new experiment instead',
    { details: { key: current.key, status: current.status } },
  );
}
