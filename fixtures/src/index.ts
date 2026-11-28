import type { Accommodation, Catalog, Review } from '@stopover/contracts';
import accommodations from '../data/accommodations.json' with { type: 'json' };
import destinations from '../data/destinations.json' with { type: 'json' };
import reviews from '../data/reviews.json' with { type: 'json' };
import roomTypes from '../data/room-types.json' with { type: 'json' };

export { CATALOG_ANCHOR_DATE, CATALOG_SEED, INVENTORY_SEED } from './seeds.js';

/**
 * The committed synthetic catalog. Validated against `catalogSchema` in this package's tests
 * rather than at runtime, so importing it costs no parsing work in the browser. JSON imports
 * widen string unions to `string`, hence the two assertions.
 */
export const catalog: Catalog = {
  destinations,
  accommodations: accommodations as Accommodation[],
  roomTypes,
  reviews: reviews as Review[],
};
