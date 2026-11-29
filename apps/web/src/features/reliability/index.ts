/**
 * Reliability feature: the SLO dashboard, failure-scenario controls and the browser workload.
 * The route imports `dashboard/reliability-dashboard` directly (see the marketplace index for
 * why). Nothing else depends on this feature: telemetry, deadlines, retries and fault injection
 * live in `@/platform`, and the marketplace's degraded states only react to service errors.
 */
export type { SloSettings, SliKind, SloService } from './model';
