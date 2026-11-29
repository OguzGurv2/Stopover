import { ServiceError, type ServiceContainer } from '@stopover/contracts';
import { memoRetry } from '../demo/load';
import { createTelemetryRecorder, type TelemetryRecorder } from '../telemetry/recorder';

/** The local transport loads on demand, so the static demo never loads its response schemas. */
export function createHttpContainer(
  apiUrl: string,
  {
    telemetry = createTelemetryRecorder({ openStore: null }),
  }: { telemetry?: TelemetryRecorder } = {},
): ServiceContainer {
  const load = memoRetry(() =>
    import('./implementation')
      .then((module) => module.createHttpServices(apiUrl, telemetry))
      .catch((cause: unknown) => {
        throw new ServiceError('UNAVAILABLE', 'Could not load the local API adapter.', { cause });
      }),
  );

  return {
    marketplace: {
      searchStays: async (...args) => (await load()).marketplace.searchStays(...args),
      getStay: async (...args) => (await load()).marketplace.getStay(...args),
      checkAvailability: async (...args) => (await load()).marketplace.checkAvailability(...args),
    },
    reservations: {
      createReservation: async (...args) => (await load()).reservations.createReservation(...args),
      cancelReservation: async (...args) => (await load()).reservations.cancelReservation(...args),
      listReservations: async (...args) => (await load()).reservations.listReservations(...args),
    },
    events: {
      track: async (...args) => (await load()).events.track(...args),
      list: async (...args) => (await load()).events.list(...args),
    },
    experiments: {
      listExperiments: async (...args) => (await load()).experiments.listExperiments(...args),
      getExperimentStatus: async (...args) =>
        (await load()).experiments.getExperimentStatus(...args),
      setExperimentStatus: async (...args) =>
        (await load()).experiments.setExperimentStatus(...args),
    },
    metrics: {
      getReliabilitySnapshot: async (...args) =>
        (await load()).metrics.getReliabilitySnapshot(...args),
      clearMeasurements: async (...args) => (await load()).metrics.clearMeasurements(...args),
    },
  };
}
