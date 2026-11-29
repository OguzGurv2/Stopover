import { createHash } from 'node:crypto';
import { Controller, Get, Headers, Inject, Param, Query, Res } from '@nestjs/common';
import {
  API_ROUTES,
  SEARCH_PARAM,
  ServiceError,
  availabilityRequestSchema,
  parseSearchParams,
  serializeSearchQuery,
  slugIdSchema,
  type SearchParamsInput,
} from '@stopover/contracts';
import {
  checkAvailability,
  getAccommodationDetail,
  indexCatalog,
  matchingDestinationIds,
  searchStays,
  validateStayDates,
} from '@stopover/domain';
import { INVENTORY_SEED } from '@stopover/fixtures';
import type { Response } from 'express';
import { z } from 'zod';
import { bookingDate, DatabaseService } from './database/database.service.js';
import { CACHE_HEADER, parse } from './http.js';
import { ReadCache } from './read-cache.js';

const searchParams = new Set<string>(Object.values(SEARCH_PARAM));
const integerParam = z.string().regex(/^\d+$/, 'Enter a whole number').transform(Number);

function bypassCache(header: string | undefined): boolean {
  return (
    header?.split(',').some((directive) => directive.trim().toLowerCase() === 'no-cache') ?? false
  );
}

function cacheKey(kind: 'search' | 'stay', parts: readonly unknown[]): string {
  const hash = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
  return `stopover:v1:${kind}:${hash}`;
}

@Controller()
export class MarketplaceController {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(ReadCache) private readonly cache: ReadCache,
  ) {}

  @Get(API_ROUTES.searchStays.path)
  async search(
    @Query() params: Record<string, unknown>,
    @Headers('cache-control') cacheControl: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const invalidKeys = Object.entries(params)
      .filter(([key, value]) => !searchParams.has(key) || typeof value !== 'string')
      .map(([path]) => ({ path, message: 'Expected one value for a known search field' }));
    if (invalidKeys.length) throw ServiceError.validation(invalidKeys);
    const { query, issues } = parseSearchParams(params as SearchParamsInput);
    if (issues.length) {
      throw ServiceError.validation(issues.map(({ param, message }) => ({ path: param, message })));
    }

    const catalog = await this.db.getCatalog();
    const today = bookingDate();
    const stay =
      query.checkIn && query.checkOut
        ? { checkIn: query.checkIn, checkOut: query.checkOut }
        : undefined;
    const destinationIds = stay ? matchingDestinationIds(catalog, query.destination) : [];
    if (stay) {
      const dateIssues = validateStayDates(stay, { today });
      if (dateIssues.length) {
        throw ServiceError.validation(
          dateIssues.map(({ field, message }) => ({ path: field, message })),
        );
      }
    }

    const key = bypassCache(cacheControl)
      ? null
      : cacheKey('search', [
          serializeSearchQuery(query).toString(),
          stay ? today : null,
          destinationIds.length > 0
            ? await this.db.getSearchVersion(
                destinationIds.length === 1 ? destinationIds[0] : undefined,
              )
            : null,
        ]);
    const { value, cache } = await this.cache.read(key, 60, async () => {
      const destinations = new Set(destinationIds);
      const roomTypeIds = catalog.accommodations
        .filter((accommodation) => destinations.has(accommodation.destinationId))
        .flatMap(({ id }) => indexCatalog(catalog).roomTypesByAccommodation.get(id) ?? [])
        .filter((room) => room.maxGuests >= query.guests)
        .map(({ id }) => id);
      const reservations =
        stay && roomTypeIds.length
          ? (await this.db.getInventorySnapshot({ ...stay, roomTypeIds })).reservations
          : [];
      return searchStays(catalog, query, { seed: INVENTORY_SEED, today, reservations });
    });
    response.setHeader(CACHE_HEADER, cache);
    return value;
  }

  @Get(API_ROUTES.getStay.path)
  async stay(
    @Param('accommodationId') accommodationId: unknown,
    @Headers('cache-control') cacheControl: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ) {
    const id = parse(slugIdSchema, accommodationId);
    const key = bypassCache(cacheControl) ? null : cacheKey('stay', [id]);
    const { value, cache } = await this.cache.read(key, 300, async () =>
      getAccommodationDetail(await this.db.getCatalog(), id),
    );
    response.setHeader(CACHE_HEADER, cache);
    return value;
  }

  @Get(API_ROUTES.checkAvailability.path)
  async availability(
    @Param('accommodationId') accommodationId: string,
    @Query() params: Record<string, unknown>,
  ) {
    const request = parse(availabilityRequestSchema, {
      ...params,
      accommodationId,
      guests: parse(integerParam, params.guests),
    });
    const today = bookingDate();
    const catalog = await this.db.getCatalog();
    const rooms = indexCatalog(catalog).roomTypesByAccommodation.get(request.accommodationId) ?? [];
    const roomTypeIds = rooms.map(({ id }) => id);
    const reservations = roomTypeIds.length
      ? (await this.db.getInventorySnapshot({ ...request, roomTypeIds })).reservations
      : [];
    return checkAvailability(catalog, request, { seed: INVENTORY_SEED, today, reservations });
  }
}
