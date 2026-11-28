/**
 * The demo's business logic and search catalog, loaded as one lazy chunk on the first service
 * call (see `load.ts`), so neither is in the initial JavaScript of any page. Reviews are a
 * second, separate chunk.
 */
import type {
  AccommodationDetail,
  AvailabilityRequest,
  AvailabilityResponse,
  Catalog,
  CreateReservationInput,
  Review,
  SearchQuery,
  SearchResultPage,
} from '@stopover/contracts';
import {
  checkAvailability,
  getAccommodationDetail,
  prepareReservation,
  searchStays,
  type DomainContext,
  type PreparedReservation,
} from '@stopover/domain';
import { INVENTORY_SEED, searchCatalog } from '@stopover/fixtures/search-catalog';

/** Search, availability and booking never read reviews, so they run on a catalog without them. */
const catalog: Catalog = { ...searchCatalog, reviews: [] };
let catalogWithReviews: Catalog | null = null;

export const seed = INVENTORY_SEED;

export function search(query: SearchQuery, context: DomainContext): SearchResultPage {
  return searchStays(catalog, query, context);
}

export function availability(
  request: AvailabilityRequest,
  context: DomainContext,
): AvailabilityResponse {
  return checkAvailability(catalog, request, context);
}

export function prepare(
  input: CreateReservationInput,
  context: DomainContext,
): PreparedReservation {
  return prepareReservation(catalog, input, context);
}

export function detail(accommodationId: string, reviews: Review[]): AccommodationDetail {
  catalogWithReviews ??= { ...searchCatalog, reviews };
  return getAccommodationDetail(catalogWithReviews, accommodationId);
}
