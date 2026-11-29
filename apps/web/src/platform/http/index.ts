import { ServiceError, type ServiceContainer } from '@stopover/contracts';
import { createBrowserMetrics } from '../metrics';
import { createTelemetryRecorder, type TelemetryRecorder } from '../telemetry/recorder';

/**
 * Local mode talks to the NestJS API over HTTP. Not implemented yet: every call rejects with a
 * clear error, but the object already satisfies `ServiceContainer`, so switching modes is a
 * build-time setting and nothing else.
 *
 * Metrics: `measured-browser` works already (this browser's telemetry, timed around these HTTP
 * calls); `measured-local-api` will be `GET /v1/metrics/reliability` (Phase 5).
 */
export function createHttpContainer(
  apiUrl: string,
  {
    telemetry = createTelemetryRecorder({ openStore: null }),
  }: { telemetry?: TelemetryRecorder } = {},
): ServiceContainer {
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
    metrics: createBrowserMetrics({
      telemetry,
      localApiUnavailable: `Measurements from the local API are not implemented yet (configured API: ${apiUrl}).`,
    }),
  };
}
