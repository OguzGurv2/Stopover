import { z } from 'zod';
import { AMENITY_CODES, amenityCodeSchema, accommodationSummarySchema } from './catalog.js';
import type { AmenityCode } from './catalog.js';
import { priceBreakdownSchema } from './pricing.js';
import {
  centsSchema,
  guestsSchema,
  isIsoDate,
  isoDateSchema,
  MAX_GUESTS,
  slugIdSchema,
} from './primitives.js';

export const SEARCH_PAGE_SIZE = 12;
export const DEFAULT_GUESTS = 2;
export const MAX_DESTINATION_QUERY_LENGTH = 80;

export const SEARCH_SORTS = ['recommended', 'price-asc', 'price-desc', 'rating-desc'] as const;
export const searchSortSchema = z.enum(SEARCH_SORTS);
export type SearchSort = z.infer<typeof searchSortSchema>;

/** Total-stay price bounds are whole euros (stored as cents) so they survive the URL round trip. */
const wholeEuroCentsSchema = centsSchema.multipleOf(100);

/**
 * A complete, validated search. Every field maps to one URL query parameter
 * (see `serializeSearchQuery` / `parseSearchParams`).
 *
 * Dates are optional: without them results list matching properties with no price
 * ("add dates to see prices"). Price filters and price sorts therefore require dates.
 */
export const searchQuerySchema = z
  .strictObject({
    /** Free text matched against destination, country, neighbourhood and property name. */
    destination: z.string().trim().max(MAX_DESTINATION_QUERY_LENGTH),
    checkIn: isoDateSchema.optional(),
    checkOut: isoDateSchema.optional(),
    guests: guestsSchema,
    /** Lower bound on the stay total (all nights, fees and taxes). */
    minTotalCents: wholeEuroCentsSchema.optional(),
    /** Upper bound on the stay total (all nights, fees and taxes). */
    maxTotalCents: wholeEuroCentsSchema.optional(),
    /** Minimum review score, 1–10. Unrated properties are excluded when set. */
    minRating: z.int().min(1).max(10).optional(),
    /** Every listed amenity must be present. Canonical form is sorted and unique. */
    amenities: z.array(amenityCodeSchema).max(AMENITY_CODES.length),
    sort: searchSortSchema,
    /** Opaque cursor from the previous page's `nextCursor`. */
    cursor: z.string().min(1).max(512).optional(),
  })
  .superRefine((query, ctx) => {
    const hasDates = query.checkIn !== undefined && query.checkOut !== undefined;
    if ((query.checkIn === undefined) !== (query.checkOut === undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: [query.checkIn === undefined ? 'checkIn' : 'checkOut'],
        message: 'Provide both check-in and check-out dates, or neither',
      });
    }
    if (hasDates && query.checkOut! <= query.checkIn!) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkOut'],
        message: 'Check-out must be after check-in',
      });
    }
    if (
      query.minTotalCents !== undefined &&
      query.maxTotalCents !== undefined &&
      query.minTotalCents > query.maxTotalCents
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxTotalCents'],
        message: 'Maximum price must not be below the minimum price',
      });
    }
    if (!hasDates) {
      for (const key of ['minTotalCents', 'maxTotalCents'] as const) {
        if (query[key] !== undefined) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'Price filters need stay dates' });
        }
      }
      if (query.sort === 'price-asc' || query.sort === 'price-desc') {
        ctx.addIssue({
          code: 'custom',
          path: ['sort'],
          message: 'Sorting by price needs stay dates',
        });
      }
    }
    if (new Set(query.amenities).size !== query.amenities.length) {
      ctx.addIssue({ code: 'custom', path: ['amenities'], message: 'Amenities must be unique' });
    }
  });
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const DEFAULT_SEARCH_QUERY: SearchQuery = {
  destination: '',
  guests: DEFAULT_GUESTS,
  amenities: [],
  sort: 'recommended',
};

/** The cheapest room type that fits the party and is free on every night of the stay. */
export const stayOfferSchema = z.strictObject({
  roomTypeId: slugIdSchema,
  roomTypeName: z.string(),
  maxGuests: guestsSchema,
  /** Minimum free units across the stay's nights (true count, never inflated or rounded). */
  unitsAvailable: z.int().min(1),
  price: priceBreakdownSchema,
  /** Last date a cancellation is free; null for non-refundable stays. */
  freeCancellationUntil: isoDateSchema.nullable(),
});
export type StayOffer = z.infer<typeof stayOfferSchema>;

export const searchResultItemSchema = z.strictObject({
  accommodation: accommodationSummarySchema,
  /** Null when the query has no dates (no price can be quoted). */
  offer: stayOfferSchema.nullable(),
});
export type SearchResultItem = z.infer<typeof searchResultItemSchema>;

export const searchResultPageSchema = z.strictObject({
  items: z.array(searchResultItemSchema),
  /** Number of matches across all pages for this query. */
  total: z.int().min(0),
  pageSize: z.int().positive(),
  /** Pass back as `cursor` to fetch the next page; null on the last page. */
  nextCursor: z.string().nullable(),
});
export type SearchResultPage = z.infer<typeof searchResultPageSchema>;

// ---------------------------------------------------------------------------------------------
// URL serialisation
// ---------------------------------------------------------------------------------------------

/** Query-string parameter names. Short and human-readable; prices are in whole euros. */
export const SEARCH_PARAM = {
  destination: 'q',
  checkIn: 'checkin',
  checkOut: 'checkout',
  guests: 'guests',
  minTotal: 'min_total',
  maxTotal: 'max_total',
  minRating: 'rating',
  amenities: 'amenities',
  sort: 'sort',
  cursor: 'cursor',
} as const;

export type SearchParamsInput =
  URLSearchParams | string | Readonly<Record<string, string | readonly string[] | undefined>>;

export interface SearchParamIssue {
  param: string;
  message: string;
}

export interface ParsedSearchParams {
  /** Always passes `searchQuerySchema`. Invalid parameters are dropped, not guessed. */
  query: SearchQuery;
  /** One entry per dropped or corrected parameter, for logging or a gentle UI notice. */
  issues: SearchParamIssue[];
}

/** Canonical form: amenities sorted, destination trimmed. Serialisation always canonicalises. */
export function canonicalizeSearchQuery(query: SearchQuery): SearchQuery {
  const canonical: SearchQuery = {
    destination: query.destination.trim(),
    guests: query.guests,
    amenities: [...new Set(query.amenities)].sort(),
    sort: query.sort,
  };
  if (query.checkIn !== undefined) canonical.checkIn = query.checkIn;
  if (query.checkOut !== undefined) canonical.checkOut = query.checkOut;
  if (query.minTotalCents !== undefined) canonical.minTotalCents = query.minTotalCents;
  if (query.maxTotalCents !== undefined) canonical.maxTotalCents = query.maxTotalCents;
  if (query.minRating !== undefined) canonical.minRating = query.minRating;
  if (query.cursor !== undefined) canonical.cursor = query.cursor;
  return canonical;
}

/**
 * Serialises a query to URL parameters in a fixed order, omitting defaults, so equal queries
 * always produce identical URLs (cache keys, shareable links, analytics).
 */
export function serializeSearchQuery(query: SearchQuery): URLSearchParams {
  const q = canonicalizeSearchQuery(query);
  const params = new URLSearchParams();
  if (q.destination !== '') params.set(SEARCH_PARAM.destination, q.destination);
  if (q.checkIn !== undefined) params.set(SEARCH_PARAM.checkIn, q.checkIn);
  if (q.checkOut !== undefined) params.set(SEARCH_PARAM.checkOut, q.checkOut);
  if (q.guests !== DEFAULT_GUESTS) params.set(SEARCH_PARAM.guests, String(q.guests));
  if (q.minTotalCents !== undefined)
    params.set(SEARCH_PARAM.minTotal, String(q.minTotalCents / 100));
  if (q.maxTotalCents !== undefined)
    params.set(SEARCH_PARAM.maxTotal, String(q.maxTotalCents / 100));
  if (q.minRating !== undefined) params.set(SEARCH_PARAM.minRating, String(q.minRating));
  if (q.amenities.length > 0) params.set(SEARCH_PARAM.amenities, q.amenities.join(','));
  if (q.sort !== 'recommended') params.set(SEARCH_PARAM.sort, q.sort);
  if (q.cursor !== undefined) params.set(SEARCH_PARAM.cursor, q.cursor);
  return params;
}

function toUrlSearchParams(input: SearchParamsInput): URLSearchParams {
  if (typeof input === 'string') return new URLSearchParams(input);
  if (input instanceof URLSearchParams) return input;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(input)) {
    if (typeof value === 'string') params.append(key, value);
    else if (value !== undefined) for (const v of value) params.append(key, v);
  }
  return params;
}

const NON_NEGATIVE_INTEGER = /^\d{1,9}$/;

/**
 * Lenient parser for user-controlled URLs: never throws, drops what it cannot use and reports
 * why. The returned query is always valid, so the UI can render immediately.
 */
export function parseSearchParams(input: SearchParamsInput): ParsedSearchParams {
  const params = toUrlSearchParams(input);
  const issues: SearchParamIssue[] = [];
  const get = (name: string): string | undefined => {
    const value = params.get(name);
    return value === null || value.trim() === '' ? undefined : value.trim();
  };
  const query: SearchQuery = { ...DEFAULT_SEARCH_QUERY, amenities: [] };

  const destination = get(SEARCH_PARAM.destination);
  if (destination !== undefined) {
    if (destination.length > MAX_DESTINATION_QUERY_LENGTH) {
      issues.push({ param: SEARCH_PARAM.destination, message: 'Destination text was shortened' });
    }
    query.destination = destination.slice(0, MAX_DESTINATION_QUERY_LENGTH).trim();
  }

  const guests = get(SEARCH_PARAM.guests);
  if (guests !== undefined) {
    const n = NON_NEGATIVE_INTEGER.test(guests) ? Number(guests) : Number.NaN;
    if (n >= 1 && n <= MAX_GUESTS) query.guests = n;
    else issues.push({ param: SEARCH_PARAM.guests, message: `Guests must be 1–${MAX_GUESTS}` });
  }

  const checkIn = get(SEARCH_PARAM.checkIn);
  const checkOut = get(SEARCH_PARAM.checkOut);
  if (checkIn !== undefined || checkOut !== undefined) {
    if (checkIn === undefined || checkOut === undefined) {
      issues.push({ param: SEARCH_PARAM.checkIn, message: 'Both dates are needed; dates ignored' });
    } else if (!isIsoDate(checkIn) || !isIsoDate(checkOut)) {
      issues.push({ param: SEARCH_PARAM.checkIn, message: 'Invalid date; dates ignored' });
    } else if (checkOut <= checkIn) {
      issues.push({ param: SEARCH_PARAM.checkOut, message: 'Check-out must be after check-in' });
    } else {
      query.checkIn = checkIn;
      query.checkOut = checkOut;
    }
  }
  const hasDates = query.checkIn !== undefined;

  const parseEuros = (param: string): number | undefined => {
    const raw = get(param);
    if (raw === undefined) return undefined;
    if (!NON_NEGATIVE_INTEGER.test(raw)) {
      issues.push({ param, message: 'Price must be a whole number of euros' });
      return undefined;
    }
    if (!hasDates) {
      issues.push({ param, message: 'Price filters need stay dates' });
      return undefined;
    }
    return Number(raw) * 100;
  };
  const minTotal = parseEuros(SEARCH_PARAM.minTotal);
  const maxTotal = parseEuros(SEARCH_PARAM.maxTotal);
  if (minTotal !== undefined && maxTotal !== undefined && minTotal > maxTotal) {
    issues.push({ param: SEARCH_PARAM.maxTotal, message: 'Price range was inverted; ignored' });
  } else {
    if (minTotal !== undefined) query.minTotalCents = minTotal;
    if (maxTotal !== undefined) query.maxTotalCents = maxTotal;
  }

  const rating = get(SEARCH_PARAM.minRating);
  if (rating !== undefined) {
    const n = NON_NEGATIVE_INTEGER.test(rating) ? Number(rating) : Number.NaN;
    if (n >= 1 && n <= 10) query.minRating = n;
    else issues.push({ param: SEARCH_PARAM.minRating, message: 'Rating must be 1–10' });
  }

  const amenities = get(SEARCH_PARAM.amenities);
  if (amenities !== undefined) {
    const known = new Set<AmenityCode>();
    for (const raw of amenities.split(',')) {
      const parsed = amenityCodeSchema.safeParse(raw.trim());
      if (parsed.success) known.add(parsed.data);
      else if (raw.trim() !== '') {
        issues.push({ param: SEARCH_PARAM.amenities, message: `Unknown amenity "${raw.trim()}"` });
      }
    }
    query.amenities = [...known].sort();
  }

  const sort = get(SEARCH_PARAM.sort);
  if (sort !== undefined) {
    const parsed = searchSortSchema.safeParse(sort);
    if (!parsed.success) {
      issues.push({ param: SEARCH_PARAM.sort, message: 'Unknown sort order' });
    } else if (!hasDates && (parsed.data === 'price-asc' || parsed.data === 'price-desc')) {
      issues.push({ param: SEARCH_PARAM.sort, message: 'Sorting by price needs stay dates' });
    } else {
      query.sort = parsed.data;
    }
  }

  const cursor = get(SEARCH_PARAM.cursor);
  if (cursor !== undefined) {
    if (cursor.length <= 512) query.cursor = cursor;
    else issues.push({ param: SEARCH_PARAM.cursor, message: 'Cursor too long; ignored' });
  }

  return { query, issues };
}
