import { ServiceError, type ServiceContainer } from '@stopover/contracts';

/**
 * Local mode talks to the NestJS API over HTTP. Not implemented yet: every call rejects with a
 * clear error, but the object already satisfies `ServiceContainer`, so switching modes is a
 * build-time setting and nothing else.
 */
export function createHttpContainer(apiUrl: string): ServiceContainer {
  const notImplemented = (): Promise<never> =>
    Promise.reject(
      new ServiceError(
        'UNAVAILABLE',
        `Local API mode is not implemented yet (configured API: ${apiUrl}). Build with NEXT_PUBLIC_STOPOVER_MODE=demo.`,
      ),
    );
  return {
    marketplace: {
      searchStays: notImplemented,
      getStay: notImplemented,
      checkAvailability: notImplemented,
    },
    reservations: {
      createReservation: notImplemented,
      cancelReservation: notImplemented,
      listReservations: notImplemented,
    },
    events: { track: notImplemented, list: notImplemented },
    experiments: {
      listExperiments: notImplemented,
      getExperimentStatus: notImplemented,
      setExperimentStatus: notImplemented,
    },
  };
}
