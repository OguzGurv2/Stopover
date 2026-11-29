import { ServiceError, type MetricsService } from '@stopover/contracts';
import type { TelemetryRecorder } from '../telemetry/recorder';

export interface BrowserMetricsOptions {
  telemetry: TelemetryRecorder;
  /** Serves `measured-local-api` (local mode, Phase 5). Absent: that source is unavailable. */
  localApi?: MetricsService;
  /** Local mode's API URL, for the message while `measured-local-api` is not implemented. */
  apiUrl?: string;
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
  apiUrl,
  now = Date.now,
}: BrowserMetricsOptions): MetricsService {
  const unavailable = () =>
    new ServiceError(
      'UNAVAILABLE',
      apiUrl === undefined
        ? 'Measurements from the local API are available in local mode (NEXT_PUBLIC_STOPOVER_MODE=local), which this public demo does not use.'
        : `Measurements from the local API are not implemented yet (configured API: ${apiUrl}).`,
      { details: { source: 'measured-local-api' } },
    );
  return {
    async getReliabilitySnapshot(query, options) {
      if (query.source === 'measured-local-api') {
        if (!localApi) throw unavailable();
        return localApi.getReliabilitySnapshot(query, options);
      }
      const { browserSnapshot } = await import('./snapshot');
      options?.signal?.throwIfAborted();
      return browserSnapshot(await telemetry.list(), query, now());
    },
    async clearMeasurements(query, options) {
      if (query.source === 'measured-local-api') {
        if (!localApi) throw unavailable();
        return localApi.clearMeasurements(query, options);
      }
      await telemetry.clear();
    },
  };
}
