import type { Accommodation, Catalog } from '@stopover/contracts';
import accommodations from '../data/accommodations.json' with { type: 'json' };
import destinations from '../data/destinations.json' with { type: 'json' };
import roomTypes from '../data/room-types.json' with { type: 'json' };

/**
 * Everything search, availability and booking need: destinations, stays and room types, but no
 * reviews. Kept separate from `./reviews` so a browser can load the two as different chunks
 * (reviews are about 70 % of the catalog bytes and only the stay details page shows them).
 */
export type SearchCatalog = Omit<Catalog, 'reviews'>;

export const searchCatalog: SearchCatalog = {
  destinations,
  accommodations: accommodations as Accommodation[],
  roomTypes,
};
