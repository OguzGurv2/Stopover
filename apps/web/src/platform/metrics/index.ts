import { ServiceError, type MetricsService } from '@stopover/contracts';
import type { TelemetryRecorder } from '../telemetry/recorder';

export interface BrowserMetricsOptions {
  telemetry: TelemetryRecorder;
  /** Serves `measured-local-api` (local mode, Phase 5). Absent: that source is unavailable. */
  localApi?: MetricsService;
  /** Why `measured-local-api` is unavailable, in words for the dashboard. */
  localApiUnavailable: string;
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
  localApiUnavailable,
  now = Date.now,
}: BrowserMetricsOptions): MetricsService {
  const unavailable = () =>
    new ServiceError('UNAVAILABLE', localApiUnavailable, {
      details: { source: 'measured-local-api' },
    });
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
