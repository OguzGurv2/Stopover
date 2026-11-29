/**
 * Experiments feature: the engineering dashboards for the experimentation module. Route
 * components are not exported here (see the marketplace index for why); routes import
 * `dashboard/experiments-dashboard` and `engineering-index` directly. Nothing else in the app
 * depends on this feature: the marketplace reads flags through `@/platform`.
 */
export type { DataSource } from './components/parts';
