/** Seed for the committed catalog. Changing it rewrites every file in `fixtures/data`. */
export const CATALOG_SEED = 'catalog-v1';

/**
 * Seed for derived nightly inventory and rates (`deriveNightlyInventory`, `deriveNightlyRate`).
 * The demo adapter and the API seed script must both use this value so the modes agree.
 */
export const INVENTORY_SEED = 20_261_128;

/** Fixed reference date for review dates, so output never depends on the clock. */
export const CATALOG_ANCHOR_DATE = '2026-11-01';
