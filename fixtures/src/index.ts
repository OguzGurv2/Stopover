import type { Catalog } from '@stopover/contracts';
import { reviews } from './reviews.js';
import { searchCatalog } from './search-catalog.js';

export { CATALOG_ANCHOR_DATE, CATALOG_SEED, INVENTORY_SEED } from './seeds.js';
export type { SearchCatalog } from './search-catalog.js';

/**
 * The committed synthetic catalog. Validated against `catalogSchema` in this package's tests
 * rather than at runtime, so importing it costs no parsing work in the browser. JSON imports
 * widen string unions to `string`, hence the assertions in the two source modules.
 *
 * Browsers that want the reviews in a separate chunk import `@stopover/fixtures/search-catalog`
 * and `@stopover/fixtures/reviews` instead.
 */
export const catalog: Catalog = { ...searchCatalog, reviews };
