import { randomUUID } from 'node:crypto';
import {
  API_ROUTES,
  DEFAULT_SEARCH_QUERY,
  ERROR_HTTP_STATUS,
  HTTP_HEADER,
  accommodationDetailSchema,
  availabilityResponseSchema,
  buildApiPath,
  errorEnvelopeSchema,
  reliabilitySnapshotSchema,
  reservationSchema,
  searchResultPageSchema,
  serializeSearchQuery,
  type ApiRouteName,
  type AvailabilityRequest,
  type CancelReservationInput,
  type CreateReservationInput,
  type Reservation,
  type SearchQuery,
} from '@stopover/contracts';
import { reviews } from '@stopover/fixtures/reviews';
import { describe, expect, it, type TestContext } from 'vitest';
import {
  availability as availabilityDemo,
  detail as detailDemo,
  search as searchDemo,
  seed as demoSeed,
} from '../../web/src/platform/demo/engine.js';

const baseUrl = process.env.STOPOVER_LIVE_API_URL;
const cacheHeader = 'X-Stopover-Cache';
const reservationsSchema = reservationSchema.array();
const today = new Date().toISOString().slice(0, 10);

function daysFromToday(days: number): string {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function request(
  name: ApiRouteName,
  options: {
    params?: Record<string, string>;
    query?: URLSearchParams;
    body?: CreateReservationInput | CancelReservationInput;
    headers?: Record<string, string>;
  } = {},
) {
  const route = API_ROUTES[name];
  const url = new URL(buildApiPath(route.path, options.params), baseUrl);
  if (options.query) url.search = options.query.toString();
  const response = await fetch(url, {
    method: route.method,
    headers: {
      accept: 'application/json',
      ...(options.body && { 'content-type': 'application/json' }),
      ...options.headers,
    },
    body: options.body && JSON.stringify(options.body),
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  });
  const body: unknown = await response.json();
  return { response, body };
}

type HttpResult = Awaited<ReturnType<typeof request>>;

function success<T>(result: HttpResult, schema: { parse(value: unknown): T }): T {
  expect(result.response.ok, JSON.stringify(result.body)).toBe(true);
  return schema.parse(result.body);
}

async function search(query: SearchQuery, bypass = false) {
  const result = await request('searchStays', {
    query: serializeSearchQuery(query),
    ...(bypass && { headers: { 'Cache-Control': 'no-cache' } }),
  });
  return {
    page: success(result, searchResultPageSchema),
    cache: result.response.headers.get(cacheHeader),
  };
}

async function checkRoom({
  accommodationId,
  checkIn,
  checkOut,
  guests,
  roomTypeId,
}: AvailabilityRequest) {
  const query = new URLSearchParams({ checkIn, checkOut, guests: String(guests) });
  if (roomTypeId) query.set('roomTypeId', roomTypeId);
  const result = await request('checkAvailability', { params: { accommodationId }, query });
  const availability = success(result, availabilityResponseSchema);
  expect(availability.rooms.map((room) => room.roomTypeId)).toEqual([roomTypeId]);
  return availability.rooms[0]!;
}

async function listReservations(participantId: string) {
  const result = await request('listReservations', {
    query: new URLSearchParams({ participantId }),
  });
  return success(result, reservationsSchema);
}

function book(input: CreateReservationInput, key: string) {
  return request('createReservation', {
    body: input,
    headers: { [HTTP_HEADER.idempotencyKey]: key },
  });
}

async function cancel(reservation: Reservation) {
  const { id: reservationId, participantId } = reservation;
  const result = await request('cancelReservation', {
    params: { reservationId },
    body: { reservationId, participantId },
  });
  const cancelled = success(result, reservationSchema);
  expect(cancelled).toMatchObject({ id: reservationId, participantId, status: 'cancelled' });
  return cancelled;
}

function participant({ onTestFinished }: TestContext) {
  const id = randomUUID();
  onTestFinished(async () => {
    for (const reservation of await listReservations(id)) {
      if (reservation.status === 'confirmed') await cancel(reservation);
    }
  });
  return id;
}

async function concurrentBookings(first: Promise<HttpResult>, second: Promise<HttpResult>) {
  const results = await Promise.allSettled([first, second]);
  return results.map((result) => {
    if (result.status === 'rejected')
      throw new Error('Concurrent booking failed', { cause: result.reason });
    return result.value;
  });
}

async function findLastRoom(offset: number) {
  const query: SearchQuery = {
    ...DEFAULT_SEARCH_QUERY,
    checkIn: daysFromToday(offset),
    checkOut: daysFromToday(offset + 2),
    sort: 'price-asc',
  };
  let cursor: string | null = null;
  do {
    const { page } = await search(cursor === null ? query : { ...query, cursor }, true);
    for (const { accommodation, offer } of page.items) {
      if (offer?.unitsAvailable !== 1) continue;
      const input = {
        accommodationId: accommodation.id,
        roomTypeId: offer.roomTypeId,
        checkIn: query.checkIn!,
        checkOut: query.checkOut!,
        guests: query.guests,
        expectedTotalCents: offer.price.totalCents,
      };
      const room = await checkRoom(input);
      expect(room).toMatchObject({ status: 'available', unitsAvailable: 1, price: offer.price });
      return { input, query: { ...query, destination: accommodation.name } };
    }
    cursor = page.nextCursor;
  } while (cursor !== null);
  throw new Error(`Seeded search has no one-unit offer for ${query.checkIn} to ${query.checkOut}`);
}

describe.skipIf(!baseUrl)('live API with seeded Postgres and Redis', () => {
  it('matches the demo engine for dated search, details and availability', async () => {
    const checkIn = daysFromToday(21);
    const checkOut = daysFromToday(23);
    const query: SearchQuery = {
      ...DEFAULT_SEARCH_QUERY,
      checkIn,
      checkOut,
      sort: 'price-asc',
    };
    const context = { seed: demoSeed, today, reservations: [] };
    const expected = searchDemo(query, context);
    const first = await search(query, true);
    expect(first.cache).toBe('bypass');
    expect(first.page).toEqual(expected);
    expect(first.page.items[0]?.offer).toBeTruthy();
    expect(first.page.nextCursor).toBeTruthy();

    const nextQuery = { ...query, cursor: first.page.nextCursor! };
    expect((await search(nextQuery, true)).page).toEqual(searchDemo(nextQuery, context));

    const accommodationId = first.page.items[0]!.accommodation.id;
    const params = { accommodationId };
    const detail = success(await request('getStay', { params }), accommodationDetailSchema);
    expect(detail).toEqual(detailDemo(accommodationId, reviews));
    const dateParams = new URLSearchParams({ checkIn, checkOut, guests: String(query.guests) });
    const availability = success(
      await request('checkAvailability', { params, query: dateParams }),
      availabilityResponseSchema,
    );
    expect(availability).toEqual(
      availabilityDemo({ accommodationId, checkIn, checkOut, guests: query.guests }, context),
    );
  }, 30_000);

  it('books the last unit once, invalidates search on both writes, and cancels idempotently', async (ctx) => {
    const { input, query } = await findLastRoom(31);
    const firstParticipant = participant(ctx);
    const secondParticipant = participant(ctx);

    const offerForStay = (page: ReturnType<typeof searchResultPageSchema.parse>) =>
      page.items.find((item) => item.accommodation.id === input.accommodationId)?.offer;
    await search(query);
    const warm = await search(query);
    expect(warm.cache).toBe('hit');
    expect(offerForStay(warm.page)).toMatchObject({
      roomTypeId: input.roomTypeId,
      unitsAvailable: 1,
    });

    const results = await concurrentBookings(
      book({ ...input, participantId: firstParticipant }, randomUUID()),
      book({ ...input, participantId: secondParticipant }, randomUUID()),
    );
    expect(results.filter(({ response }) => response.ok)).toHaveLength(1);
    const winner = success(
      results.find(({ response }) => response.ok)!,
      reservationSchema,
    );
    const loser = results.find(({ response }) => !response.ok)!;
    expect(loser.response.status).toBe(ERROR_HTTP_STATUS.NOT_AVAILABLE);
    expect(errorEnvelopeSchema.parse(loser.body).error.code).toBe('NOT_AVAILABLE');
    expect(winner).toMatchObject({ status: 'confirmed', roomTypeId: input.roomTypeId });
    for (const participantId of [firstParticipant, secondParticipant]) {
      expect(await listReservations(participantId)).toEqual(
        participantId === winner.participantId ? [winner] : [],
      );
    }
    expect(await checkRoom(input)).toMatchObject({ status: 'sold-out', unitsAvailable: 0 });

    const bookedSearch = await search(query);
    expect(bookedSearch.cache).toBe('miss');
    expect(offerForStay(bookedSearch.page)?.roomTypeId).not.toBe(input.roomTypeId);
    expect(await search(query)).toEqual({ cache: 'hit', page: bookedSearch.page });

    const cancelled = await cancel(winner);
    expect(cancelled.cancelledAt).toBeTruthy();
    const restoredSearch = await search(query);
    expect(restoredSearch).toEqual({ cache: 'miss', page: warm.page });
    expect(await search(query)).toEqual({ cache: 'hit', page: warm.page });
    expect(await cancel(winner)).toEqual(cancelled);
    expect(await listReservations(winner.participantId)).toEqual([cancelled]);
    expect(await checkRoom(input)).toMatchObject({ status: 'available', unitsAvailable: 1 });
  }, 30_000);

  it('replays simultaneous uses of one key and rejects a changed payload', async (ctx) => {
    const { input } = await findLastRoom(45);
    const participantId = participant(ctx);
    const payload = { ...input, participantId };
    const key = randomUUID();
    const [first, second] = (await concurrentBookings(book(payload, key), book(payload, key))).map(
      (result) => success(result, reservationSchema),
    );
    expect(first).toMatchObject({
      status: 'confirmed',
      participantId,
      roomTypeId: input.roomTypeId,
    });
    expect(second).toEqual(first);
    expect(await listReservations(participantId)).toEqual([first]);
    expect(await checkRoom(input)).toMatchObject({ status: 'sold-out', unitsAvailable: 0 });

    const reused = await book(
      { ...payload, expectedTotalCents: payload.expectedTotalCents + 100 },
      key,
    );
    expect(reused.response.status).toBe(ERROR_HTTP_STATUS.IDEMPOTENCY_KEY_REUSED);
    expect(errorEnvelopeSchema.parse(reused.body).error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await listReservations(participantId)).toEqual([first]);
    const cancelled = await cancel(first!);
    expect(success(await book(payload, key), reservationSchema)).toEqual(first);
    expect(await listReservations(participantId)).toEqual([cancelled]);
  }, 30_000);

  it('reports search latency and Redis observations as local API measurements', async () => {
    const from = Date.now() - 1_000;
    await search(DEFAULT_SEARCH_QUERY);
    expect((await search(DEFAULT_SEARCH_QUERY)).cache).toBe('hit');
    await search(DEFAULT_SEARCH_QUERY, true);
    const snapshot = success(
      await request('reliabilitySnapshot', {
        query: new URLSearchParams({
          source: 'measured-local-api',
          from: String(from),
          to: String(Date.now() + 1_000),
          bucketMs: '1000',
        }),
      }),
      reliabilitySnapshotSchema,
    );
    expect(snapshot.source).toBe('measured-local-api');
    const counts = snapshot.services.find(({ service }) => service === 'search')?.totals;
    expect(counts?.good).toBeGreaterThanOrEqual(3);
    expect(counts?.cacheHits).toBeGreaterThanOrEqual(1);
    expect(counts?.cacheBypassed).toBeGreaterThanOrEqual(1);
    expect(counts?.latencyMs.p95).toBeGreaterThan(0);
  }, 30_000);
});
