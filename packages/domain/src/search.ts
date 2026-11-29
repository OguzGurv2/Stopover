import {
  SEARCH_PAGE_SIZE,
  searchQuerySchema,
  serializeSearchQuery,
  ServiceError,
  type Accommodation,
  type Catalog,
  type Destination,
  type RoomType,
  type SearchQuery,
  type SearchResultPage,
  type SearchSort,
  type StayOffer,
  type SearchResultItem,
} from '@stopover/contracts';
import { getStayInventory } from './availability.js';
import { freeCancellationUntil } from './cancellation.js';
import {
  indexCatalog,
  recommendedScore,
  requireDestination,
  toAccommodationSummary,
} from './catalog-index.js';
import type { DomainContext } from './context.js';
import { validateStayDates } from './dates.js';
import { priceStay } from './pricing.js';
import { hashString } from './random.js';
import { decodeBase64Url, encodeBase64Url } from './base64url.js';
import { normalizeText } from './text.js';

export interface SearchContext extends DomainContext {
  /** Defaults to `SEARCH_PAGE_SIZE` (12). */
  pageSize?: number;
}

function destinationTokens(text: string): string[] {
  return normalizeText(text)
    .split(/\s+/)
    .filter((token) => token !== '');
}

function matchesText(
  tokens: readonly string[],
  accommodation: Accommodation,
  destination: Destination,
): boolean {
  if (tokens.length === 0) return true;
  const haystack = normalizeText(
    `${destination.name} ${destination.country} ${accommodation.neighbourhood} ${accommodation.name}`,
  );
  return tokens.every((token) => haystack.includes(token));
}

/** A text query can span destinations because it also matches neighbourhoods and stay names. */
export function matchingDestinationIds(catalog: Catalog, text: string): string[] {
  const index = indexCatalog(catalog);
  const tokens = destinationTokens(text);
  const ids = catalog.accommodations
    .filter((stay) => matchesText(tokens, stay, requireDestination(index, stay.destinationId)))
    .map((stay) => stay.destinationId);
  return [...new Set(ids)].sort();
}

/** Cheapest room type that fits the party and has a unit free on every night; ties by id. */
function cheapestOffer(
  accommodation: Accommodation,
  destination: Destination,
  roomTypes: readonly RoomType[],
  stay: { checkIn: string; checkOut: string },
  context: DomainContext,
): StayOffer | null {
  let best: StayOffer | null = null;
  for (const roomType of roomTypes) {
    const inventory = getStayInventory(
      context.seed,
      roomType,
      stay.checkIn,
      stay.checkOut,
      context.reservations,
    );
    if (inventory.unitsAvailable < 1) continue;
    const price = priceStay({
      nightlyRates: inventory.nights.map((n) => ({ date: n.date, rateCents: n.rateCents })),
      cleaningFeeCents: accommodation.cleaningFeeCents,
      taxRateBps: destination.taxRateBps,
    });
    if (
      best === null ||
      price.totalCents < best.price.totalCents ||
      (price.totalCents === best.price.totalCents && roomType.id < best.roomTypeId)
    ) {
      best = {
        roomTypeId: roomType.id,
        roomTypeName: roomType.name,
        maxGuests: roomType.maxGuests,
        unitsAvailable: inventory.unitsAvailable,
        price,
        freeCancellationUntil: freeCancellationUntil(
          accommodation.cancellationPolicy,
          stay.checkIn,
        ),
      };
    }
  }
  return best;
}

/**
 * One integer per result such that ascending `(key, id)` is the full sort order. Folding every
 * sort into "ascending key, then id" is what makes the cursor a simple keyset comparison.
 */
function sortKey(sort: SearchSort, accommodation: Accommodation, offer: StayOffer | null): number {
  switch (sort) {
    case 'recommended':
      return -recommendedScore(accommodation);
    case 'rating-desc':
      // Unrated properties sort last.
      return accommodation.ratingAverage === null
        ? 0
        : -Math.round(accommodation.ratingAverage * 10);
    case 'price-asc':
    case 'price-desc': {
      if (offer === null) throw new Error('Price sort without an offer (dates are required)');
      return sort === 'price-asc' ? offer.price.totalCents : -offer.price.totalCents;
    }
  }
}

interface Ranked {
  key: number;
  id: string;
  item: SearchResultItem;
}

function compareRanked(a: Pick<Ranked, 'key' | 'id'>, b: Pick<Ranked, 'key' | 'id'>): number {
  if (a.key !== b.key) return a.key < b.key ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

interface CursorPayload {
  /** Format version. */
  v: 1;
  /** Fingerprint of the query (minus cursor) the cursor belongs to. */
  f: string;
  /** Sort key and id of the last item on the previous page. */
  k: number;
  id: string;
}

/** Hash of the canonical URL form of the query without its cursor. */
export function searchFingerprint(query: SearchQuery): string {
  const { cursor: _cursor, ...rest } = query;
  return hashString(serializeSearchQuery(rest).toString()).toString(16).padStart(8, '0');
}

function encodeCursor(payload: CursorPayload): string {
  return encodeBase64Url(JSON.stringify(payload));
}

function decodeCursor(cursor: string, fingerprint: string): CursorPayload {
  const invalid = (message: string) =>
    ServiceError.validation([{ path: 'cursor', message }], 'Invalid cursor');
  let payload: unknown;
  try {
    payload = JSON.parse(decodeBase64Url(cursor));
  } catch {
    throw invalid('Cursor is malformed');
  }
  const p = payload as Partial<CursorPayload> | null;
  if (
    typeof p !== 'object' ||
    p === null ||
    p.v !== 1 ||
    typeof p.f !== 'string' ||
    typeof p.k !== 'number' ||
    !Number.isSafeInteger(p.k) ||
    typeof p.id !== 'string'
  ) {
    throw invalid('Cursor is malformed');
  }
  if (p.f !== fingerprint)
    throw invalid('Cursor belongs to a different search; start from the first page');
  return { v: 1, f: p.f, k: p.k, id: p.id };
}

/**
 * Filter → sort → keyset-paginate the catalog.
 *
 * - Text: every word of `destination` must appear in destination, country, neighbourhood or name.
 * - Capacity: some room type must sleep `guests`.
 * - With dates: that room type must have a unit free on *every* night (derived inventory minus
 *   `context.reservations`); the cheapest such room is the offer and its total drives price
 *   filters and price sorts.
 * - Order: by sort key, ties always broken by id, so the order is total and stable.
 * - Cursor: encodes the last (key, id); the next page starts strictly after it. Items that
 *   become unavailable between pages drop out without shifting or duplicating others.
 *
 * Throws `VALIDATION_FAILED` for an invalid query, invalid dates or a foreign cursor.
 */
export function searchStays(
  catalog: Catalog,
  query: SearchQuery,
  context: SearchContext,
): SearchResultPage {
  const parsed = searchQuerySchema.safeParse(query);
  if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
  const q = parsed.data;
  const stay =
    q.checkIn !== undefined && q.checkOut !== undefined
      ? { checkIn: q.checkIn, checkOut: q.checkOut }
      : null;
  if (stay) {
    const issues = validateStayDates(stay, context);
    if (issues.length > 0)
      throw ServiceError.validation(issues.map((i) => ({ path: i.field, message: i.message })));
  }
  const pageSize = context.pageSize ?? SEARCH_PAGE_SIZE;
  if (!Number.isInteger(pageSize) || pageSize < 1)
    throw new RangeError(`Invalid page size ${pageSize}`);

  const index = indexCatalog(catalog);
  const tokens = destinationTokens(q.destination);
  const ranked: Ranked[] = [];

  for (const accommodation of catalog.accommodations) {
    if (q.minRating !== undefined && (accommodation.ratingAverage ?? 0) < q.minRating) continue;
    if (!q.amenities.every((a) => accommodation.amenities.includes(a))) continue;
    const destination = requireDestination(index, accommodation.destinationId);
    if (!matchesText(tokens, accommodation, destination)) continue;
    const fitting = (index.roomTypesByAccommodation.get(accommodation.id) ?? []).filter(
      (r) => r.maxGuests >= q.guests,
    );
    if (fitting.length === 0) continue;

    let offer: StayOffer | null = null;
    if (stay) {
      offer = cheapestOffer(accommodation, destination, fitting, stay, context);
      if (offer === null) continue;
      if (q.minTotalCents !== undefined && offer.price.totalCents < q.minTotalCents) continue;
      if (q.maxTotalCents !== undefined && offer.price.totalCents > q.maxTotalCents) continue;
    }
    ranked.push({
      key: sortKey(q.sort, accommodation, offer),
      id: accommodation.id,
      item: { accommodation: toAccommodationSummary(index, accommodation), offer },
    });
  }
  ranked.sort(compareRanked);

  const fingerprint = searchFingerprint(q);
  let start = 0;
  if (q.cursor !== undefined) {
    const after = decodeCursor(q.cursor, fingerprint);
    start = ranked.findIndex((r) => compareRanked(r, { key: after.k, id: after.id }) > 0);
    if (start === -1) start = ranked.length;
  }
  const page = ranked.slice(start, start + pageSize);
  const last = page.at(-1);
  const hasMore = start + pageSize < ranked.length;
  return {
    items: page.map((r) => r.item),
    total: ranked.length,
    pageSize,
    nextCursor:
      hasMore && last ? encodeCursor({ v: 1, f: fingerprint, k: last.key, id: last.id }) : null,
  };
}
