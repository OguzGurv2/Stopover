import {
  ServiceError,
  type Accommodation,
  type AccommodationDetail,
  type AccommodationSummary,
  type Catalog,
  type Destination,
  type Review,
  type RoomType,
} from '@stopover/contracts';

export interface CatalogIndex {
  catalog: Catalog;
  destinationsById: ReadonlyMap<string, Destination>;
  accommodationsById: ReadonlyMap<string, Accommodation>;
  roomTypesById: ReadonlyMap<string, RoomType>;
  roomTypesByAccommodation: ReadonlyMap<string, readonly RoomType[]>;
  reviewsByAccommodation: ReadonlyMap<string, readonly Review[]>;
}

const cache = new WeakMap<Catalog, CatalogIndex>();

function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/** Builds (once per catalog object) the lookup maps every query uses. */
export function indexCatalog(catalog: Catalog): CatalogIndex {
  const cached = cache.get(catalog);
  if (cached) return cached;
  const reviewsByAccommodation = groupBy(catalog.reviews, (r) => r.accommodationId);
  for (const reviews of reviewsByAccommodation.values()) {
    reviews.sort((a, b) =>
      a.publishedOn === b.publishedOn
        ? a.id.localeCompare(b.id)
        : a.publishedOn < b.publishedOn
          ? 1
          : -1,
    );
  }
  const index: CatalogIndex = {
    catalog,
    destinationsById: new Map(catalog.destinations.map((d) => [d.id, d])),
    accommodationsById: new Map(catalog.accommodations.map((a) => [a.id, a])),
    roomTypesById: new Map(catalog.roomTypes.map((r) => [r.id, r])),
    roomTypesByAccommodation: groupBy(catalog.roomTypes, (r) => r.accommodationId),
    reviewsByAccommodation,
  };
  cache.set(catalog, index);
  return index;
}

export function requireAccommodation(index: CatalogIndex, accommodationId: string): Accommodation {
  const accommodation = index.accommodationsById.get(accommodationId);
  if (!accommodation) {
    throw new ServiceError('NOT_FOUND', `No stay with id "${accommodationId}"`, {
      details: { accommodationId },
    });
  }
  return accommodation;
}

export function requireDestination(index: CatalogIndex, destinationId: string): Destination {
  const destination = index.destinationsById.get(destinationId);
  if (!destination) throw new Error(`Catalog integrity: unknown destination "${destinationId}"`);
  return destination;
}

export function toAccommodationSummary(
  index: CatalogIndex,
  accommodation: Accommodation,
): AccommodationSummary {
  const { description: _d, checkInFrom: _i, checkOutUntil: _o, ...summary } = accommodation;
  return {
    ...summary,
    destinationName: requireDestination(index, accommodation.destinationId).name,
  };
}

export function getAccommodationDetail(
  catalog: Catalog,
  accommodationId: string,
): AccommodationDetail {
  const index = indexCatalog(catalog);
  const accommodation = requireAccommodation(index, accommodationId);
  return {
    ...accommodation,
    destination: requireDestination(index, accommodation.destinationId),
    roomTypes: [...(index.roomTypesByAccommodation.get(accommodation.id) ?? [])],
    reviews: [...(index.reviewsByAccommodation.get(accommodation.id) ?? [])],
  };
}

/** Prior used to shrink ratings with few reviews (a Bayesian average). */
export const RECOMMENDED_PRIOR = { mean: 7.5, weight: 5 } as const;

/**
 * "Recommended" ordering score, in hundredths: the review average shrunk toward 7.5 in
 * proportion to how few reviews there are, so 9.8 from two reviews does not outrank 9.1 from
 * forty. Purely review-based: no paid placement, no hidden boosts.
 */
export function recommendedScore(
  accommodation: Pick<Accommodation, 'ratingAverage' | 'reviewCount'>,
): number {
  const { mean, weight } = RECOMMENDED_PRIOR;
  const n = accommodation.ratingAverage === null ? 0 : accommodation.reviewCount;
  const sum = (accommodation.ratingAverage ?? 0) * n;
  return Math.round(((mean * weight + sum) / (weight + n)) * 100);
}
