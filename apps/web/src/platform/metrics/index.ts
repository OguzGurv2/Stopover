import { ServiceError, type MetricsService } from '@stopover/contracts';
import type { TelemetryRecorder } from '../telemetry/recorder';

export interface BrowserMetricsOptions {
  telemetry: TelemetryRecorder;
  /** Serves `measured-local-api` in local mode. */
  localApi?: Pick<MetricsService, 'getReliabilitySnapshot'>;
  now?: () => number;
}

/**
 * The metrics service both adapters expose. `measured-browser` is summarised from this
 * browser's telemetry by `@stopover/domain` (loaded lazily: only the dashboard asks);
 * `measured-local-api` is delegated to the API when there is one.
 */
export function createBrowserMetrics({
  telemetry,
  localApi,
  now = Date.now,
}: BrowserMetricsOptions): MetricsService {
  const unavailable = () =>
    new ServiceError(
      'UNAVAILABLE',
      'Measurements from the local API are available in local mode (NEXT_PUBLIC_STOPOVER_MODE=local).',
      { details: { source: 'measured-local-api' } },
    );
  return {
    async getReliabilitySnapshot(query, options) {
      options?.signal?.throwIfAborted();
      if (query.source === 'measured-local-api') {
        if (!localApi) throw unavailable();
        return localApi.getReliabilitySnapshot(query, options);
      }
      const { browserSnapshot } = await import('./snapshot');
      const records = await telemetry.list();
      options?.signal?.throwIfAborted();
      return browserSnapshot(records, query, now());
    },
    async clearMeasurements(query, options) {
      options?.signal?.throwIfAborted();
      if (query.source === 'measured-local-api') {
        if (!localApi) throw unavailable();
        throw new ServiceError('UNAVAILABLE', 'Only browser measurements can be cleared.', {
          details: { source: query.source },
        });
      }
      await telemetry.clear();
    },
  };
}
