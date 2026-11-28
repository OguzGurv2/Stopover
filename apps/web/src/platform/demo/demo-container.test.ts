import {
  DEFAULT_SEARCH_QUERY,
  priceChangedDetailsSchema,
  reservationSchema,
  searchResultPageSchema,
  ServiceError,
  type CreateReservationInput,
  type ProductEvent,
  type RoomType,
} from '@stopover/contracts';
import { addDays, checkAvailability, deriveNightlyInventory } from '@stopover/domain';
import { catalog, INVENTORY_SEED } from '@stopover/fixtures';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixedClock } from '../clock';
import { createPlatform, wrapContainer, type ServiceCall } from '../container';
import { createDemoContainer } from './index';
import { noLatency } from './latency';
import { createMemoryStore, openDemoStore, openIndexedDbStore, type DemoStore } from './store';

const TODAY = '2027-01-11';
const clock = fixedClock('2027-01-11T09:30:00.000Z', TODAY);
const participantId = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

function demo(store: DemoStore = createMemoryStore(), extra = {}) {
  return createDemoContainer({
    clock,
    latency: noLatency,
    openStore: () => Promise.resolve(store),
    ...extra,
  });
}

/** A room type and a one-night stay for which exactly one unit is free (from derived data). */
function findSingleUnitStay(): { room: RoomType; checkIn: string; checkOut: string } {
  for (const room of catalog.roomTypes) {
    if (room.maxGuests < 2) continue;
    for (let offset = 7; offset < 120; offset++) {
      const checkIn = addDays(TODAY, offset);
      if (deriveNightlyInventory(INVENTORY_SEED, room, checkIn) === 1) {
        return { room, checkIn, checkOut: addDays(checkIn, 1) };
      }
    }
  }
  throw new Error('test setup: no single-unit night found');
}

function quote(room: RoomType, checkIn: string, checkOut: string): number {
  const response = checkAvailability(
    catalog,
    { accommodationId: room.accommodationId, roomTypeId: room.id, checkIn, checkOut, guests: 2 },
    { seed: INVENTORY_SEED, today: TODAY },
  );
  const price = response.rooms[0]?.price;
  if (!price) throw new Error('test setup: room not available');
  return price.totalCents;
}

const single = findSingleUnitStay();
const bookingInput = (overrides: Partial<CreateReservationInput> = {}): CreateReservationInput => ({
  participantId,
  accommodationId: single.room.accommodationId,
  roomTypeId: single.room.id,
  checkIn: single.checkIn,
  checkOut: single.checkOut,
  guests: 2,
  expectedTotalCents: quote(single.room, single.checkIn, single.checkOut),
  ...overrides,
});

async function rejectionOf(promise: Promise<unknown>): Promise<ServiceError> {
  try {
    await promise;
  } catch (error) {
    if (ServiceError.is(error)) return error;
    throw error;
  }
  throw new Error('expected a rejection');
}

describe('demo marketplace', () => {
  it('searches the catalog and returns pages that satisfy the response schema', async () => {
    const services = demo();
    const page = await services.marketplace.searchStays({
      ...DEFAULT_SEARCH_QUERY,
      destination: 'lisbon',
      checkIn: '2027-02-01',
      checkOut: '2027-02-04',
    });
    expect(searchResultPageSchema.parse(page)).toEqual(page);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((i) => i.accommodation.destinationName === 'Lisbon')).toBe(true);
    expect(page.items.every((i) => i.offer !== null)).toBe(true);
  });

  it('rejects invalid queries with VALIDATION_FAILED', async () => {
    const error = await rejectionOf(
      demo().marketplace.searchStays({ ...DEFAULT_SEARCH_QUERY, sort: 'price-asc' }),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
  });

  it('loads reviews only for stay details', async () => {
    const reviews = vi.fn(() => Promise.resolve(catalog.reviews));
    const services = demo(createMemoryStore(), { loadReviews: reviews });
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect(reviews).not.toHaveBeenCalled();
    const detail = await services.marketplace.getStay('lis-003');
    expect(reviews).toHaveBeenCalledTimes(1);
    expect(detail.reviews.every((r) => r.accommodationId === 'lis-003')).toBe(true);
    expect((await rejectionOf(services.marketplace.getStay('nope-000'))).code).toBe('NOT_FOUND');
  });

  it('maps a failed catalog chunk to UNAVAILABLE and recovers on retry', async () => {
    let attempts = 0;
    const flaky = () => {
      attempts++;
      return attempts === 1
        ? Promise.reject(new TypeError('Failed to fetch dynamically imported module'))
        : import('./implementation');
    };
    const services = demo(createMemoryStore(), { loadImplementation: flaky });
    const error = await rejectionOf(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY));
    expect(error.code).toBe('UNAVAILABLE');
    expect(error.retryable).toBe(true);
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).resolves.toHaveProperty(
      'total',
    );
  });
});

describe('demo reservations', () => {
  it('creates a reservation that removes the unit from search and availability', async () => {
    const services = demo();
    const reservation = await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'key-0000001',
    });
    expect(reservationSchema.parse(reservation)).toEqual(reservation);
    expect(reservation.status).toBe('confirmed');

    const availability = await services.marketplace.checkAvailability({
      accommodationId: single.room.accommodationId,
      roomTypeId: single.room.id,
      checkIn: single.checkIn,
      checkOut: single.checkOut,
      guests: 2,
    });
    expect(availability.rooms[0]?.status).toBe('sold-out');
  });

  it('replays the same key with the same payload instead of booking twice', async () => {
    const services = demo();
    const first = await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'retry-key-1',
    });
    const retry = await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'retry-key-1',
    });
    expect(retry).toEqual(first);
    expect(await services.reservations.listReservations({ participantId })).toHaveLength(1);
  });

  it('rejects the same key with a different payload', async () => {
    const services = demo();
    await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'key-reuse-1',
    });
    const error = await rejectionOf(
      services.reservations.createReservation(bookingInput({ guests: 1 }), {
        idempotencyKey: 'key-reuse-1',
      }),
    );
    expect(error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('returns PRICE_CHANGED with the new breakdown when the expected total is stale', async () => {
    const services = demo();
    const current = bookingInput().expectedTotalCents;
    const error = await rejectionOf(
      services.reservations.createReservation(bookingInput({ expectedTotalCents: current + 500 }), {
        idempotencyKey: 'stale-price-1',
      }),
    );
    expect(error.code).toBe('PRICE_CHANGED');
    expect(priceChangedDetailsSchema.parse(error.details).price.totalCents).toBe(current);
    // Nothing was written, so the key is still free for the confirmed attempt.
    expect(await services.reservations.listReservations({ participantId })).toEqual([]);
  });

  it('says NOT_AVAILABLE when the last unit is already taken', async () => {
    const services = demo();
    await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'first-guest',
    });
    const error = await rejectionOf(
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'second-guest' }),
    );
    expect(error.code).toBe('NOT_AVAILABLE');
  });

  it('turns a lost race between check and commit into RESERVATION_CONFLICT', async () => {
    const services = demo();
    const results = await Promise.allSettled([
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'racer-one' }),
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'racer-two' }),
    ]);
    const outcomes = results.map((r) =>
      r.status === 'fulfilled' ? 'created' : (r.reason as ServiceError).code,
    );
    expect(outcomes.sort()).toEqual(['RESERVATION_CONFLICT', 'created']);
  });

  it('cancels, refunds inside the free window and frees the unit again', async () => {
    const services = demo();
    const reservation = await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'cancel-me-1',
    });
    const cancelled = await services.reservations.cancelReservation({
      reservationId: reservation.id,
      participantId,
    });
    expect(cancelled.status).toBe('cancelled');
    const expectedRefund =
      reservation.freeCancellationUntil !== null && TODAY <= reservation.freeCancellationUntil
        ? reservation.price.totalCents
        : 0;
    expect(cancelled.refundCents).toBe(expectedRefund);
    await expect(
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'rebook-1' }),
    ).resolves.toMatchObject({ status: 'confirmed' });
  });

  it("hides other participants' reservations", async () => {
    const services = demo();
    const reservation = await services.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'mine-only-1',
    });
    const stranger = '1a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';
    expect(await services.reservations.listReservations({ participantId: stranger })).toEqual([]);
    const error = await rejectionOf(
      services.reservations.cancelReservation({
        reservationId: reservation.id,
        participantId: stranger,
      }),
    );
    expect(error.code).toBe('NOT_FOUND');
  });
});

describe('demo call behaviour', () => {
  it('rejects with the AbortError when the caller cancels', async () => {
    const services = createDemoContainer({
      clock,
      latency: () => 50,
      openStore: () => Promise.resolve(createMemoryStore()),
    });
    const controller = new AbortController();
    const pending = services.marketplace.searchStays(DEFAULT_SEARCH_QUERY, {
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('times out with TIMEOUT when the deadline passes first', async () => {
    const services = createDemoContainer({
      clock,
      latency: () => 50,
      timeoutMs: { searchStays: 5 },
      openStore: () => Promise.resolve(createMemoryStore()),
    });
    const error = await rejectionOf(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY));
    expect(error.code).toBe('TIMEOUT');
    expect(error.retryable).toBe(true);
  });

  it('wraps every service method through one interceptor seam', async () => {
    const seen: string[] = [];
    const services = wrapContainer(demo(), [
      async (call: ServiceCall, proceed) => {
        seen.push(`${call.service}.${call.method}`);
        return proceed();
      },
    ]);
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    await services.experiments.listExperiments();
    expect(seen).toEqual(['marketplace.searchStays', 'experiments.listExperiments']);
  });

  it('selects the demo adapter by default and a typed local adapter when asked', async () => {
    expect(createPlatform({ mode: 'demo', apiUrl: 'http://localhost:4000' }).mode).toBe('demo');
    const local = createPlatform({ mode: 'local', apiUrl: 'http://localhost:4000' });
    const error = await rejectionOf(local.services.marketplace.searchStays(DEFAULT_SEARCH_QUERY));
    expect(error.code).toBe('UNAVAILABLE');
    expect(await local.storageKind()).toBe('server');
  });
});

describe('demo events', () => {
  const event = (eventId: string): ProductEvent => ({
    eventId,
    participantId,
    occurredAt: '2027-01-11T10:00:00.000Z',
    source: 'demo-interaction',
    type: 'stay_viewed',
    properties: { accommodationId: 'lis-003', resultPosition: 1 },
  });

  it('deduplicates by eventId', async () => {
    const services = demo();
    const a = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    const b = '7f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
    expect(await services.events.track([event(a), event(b)])).toEqual({
      accepted: 2,
      duplicates: 0,
    });
    expect(await services.events.track([event(a)])).toEqual({ accepted: 0, duplicates: 1 });
    expect(await services.events.list({ source: 'demo-interaction' })).toHaveLength(2);
  });

  it('rejects malformed events', async () => {
    const error = await rejectionOf(demo().events.track([{ ...event('not-a-uuid') }]));
    expect(error.code).toBe('VALIDATION_FAILED');
  });
});

describe('IndexedDB store', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('persists reservations and keys across store instances (page reloads)', async () => {
    const first = demo(await openIndexedDbStore());
    const reservation = await first.reservations.createReservation(bookingInput(), {
      idempotencyKey: 'persisted-1',
    });
    const second = demo(await openIndexedDbStore());
    expect(await second.reservations.listReservations({ participantId })).toEqual([reservation]);
    await expect(
      second.reservations.createReservation(bookingInput(), { idempotencyKey: 'persisted-1' }),
    ).resolves.toEqual(reservation);
  });

  it('keeps the race outcome atomic inside one transaction', async () => {
    const services = demo(await openIndexedDbStore());
    const results = await Promise.allSettled([
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'idb-racer-1' }),
      services.reservations.createReservation(bookingInput(), { idempotencyKey: 'idb-racer-2' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await services.reservations.listReservations({ participantId })).toHaveLength(1);
  });

  it('falls back to memory when IndexedDB is missing', async () => {
    // @ts-expect-error simulate a browser without IndexedDB
    delete globalThis.indexedDB;
    expect((await openDemoStore()).kind).toBe('memory');
  });
});
