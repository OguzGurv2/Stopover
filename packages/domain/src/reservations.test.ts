import { describe, expect, it } from 'vitest';
import {
  priceChangedDetailsSchema,
  ServiceError,
  type CreateReservationInput,
  type Reservation,
} from '@stopover/contracts';
import { SEED, smallCatalog, TODAY } from '../test/small-catalog.js';
import { checkAvailability } from './availability.js';
import { computeRefundCents, freeCancellationUntil } from './cancellation.js';
import type { DomainContext, ReservedStay } from './context.js';
import { deriveNightlyInventory } from './inventory.js';
import {
  buildReservation,
  cancelReservation,
  prepareReservation,
  reservationFingerprint,
  staysOverlap,
} from './reservations.js';

const ctx: DomainContext = { seed: SEED, today: TODAY };
const participantId = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';
const stay = { checkIn: '2027-03-10', checkOut: '2027-03-12' };

function quotedTotal(accommodationId: string, roomTypeId: string, context = ctx): number {
  const room = checkAvailability(
    smallCatalog,
    { accommodationId, ...stay, guests: 2, roomTypeId },
    context,
  ).rooms[0]!;
  if (!room.price) throw new Error(`test setup: ${roomTypeId} is not available`);
  return room.price.totalCents;
}

const input = (overrides: Partial<CreateReservationInput> = {}): CreateReservationInput => ({
  participantId,
  accommodationId: 'lis-001',
  roomTypeId: 'lis-001-r1',
  ...stay,
  guests: 2,
  expectedTotalCents: quotedTotal('lis-001', 'lis-001-r1'),
  ...overrides,
});

function errorOf(fn: () => unknown): ServiceError {
  try {
    fn();
  } catch (e) {
    if (ServiceError.is(e)) return e;
    throw e;
  }
  throw new Error('expected a ServiceError');
}

describe('prepareReservation', () => {
  it('accepts a valid request and prices it exactly as availability did', () => {
    const prepared = prepareReservation(smallCatalog, input(), ctx);
    expect(prepared.price.totalCents).toBe(input().expectedTotalCents);
    expect(prepared.freeCancellationUntil).toBe('2027-03-07');
    expect(prepared.unitsAvailable).toBeGreaterThan(0);
  });

  it('rejects unknown stays and room types from another property as NOT_FOUND', () => {
    expect(
      errorOf(() => prepareReservation(smallCatalog, input({ accommodationId: 'zzz-999' }), ctx))
        .code,
    ).toBe('NOT_FOUND');
    expect(
      errorOf(() => prepareReservation(smallCatalog, input({ roomTypeId: 'ams-001-r1' }), ctx))
        .code,
    ).toBe('NOT_FOUND');
  });

  it('rejects too many guests for the room and past dates together', () => {
    const error = errorOf(() =>
      prepareReservation(
        smallCatalog,
        input({ guests: 3, checkIn: '2027-02-27', checkOut: '2027-03-01' }),
        ctx,
      ),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
    expect((error.details?.issues as { path: string }[]).map((i) => i.path)).toEqual([
      'checkIn',
      'guests',
    ]);
  });

  it('rejects a total that differs from the current price with PRICE_CHANGED and the new price', () => {
    const current = input().expectedTotalCents;
    const error = errorOf(() =>
      prepareReservation(smallCatalog, input({ expectedTotalCents: current - 100 }), ctx),
    );
    expect(error.code).toBe('PRICE_CHANGED');
    expect(error.retryable).toBe(false);
    const details = priceChangedDetailsSchema.parse(error.details);
    expect(details.expectedTotalCents).toBe(current - 100);
    expect(details.price.totalCents).toBe(current);
  });

  it('prevents overbooking: NOT_AVAILABLE once reservations consume a night', () => {
    const room = smallCatalog.roomTypes.find((r) => r.id === 'lis-001-r1')!;
    const units = deriveNightlyInventory(SEED, room, '2027-03-11');
    const taken: ReservedStay[] = Array.from({ length: units }, () => ({
      roomTypeId: room.id,
      checkIn: '2027-03-11',
      checkOut: '2027-03-12',
      status: 'confirmed',
    }));
    const error = errorOf(() =>
      prepareReservation(smallCatalog, input(), { ...ctx, reservations: taken }),
    );
    expect(error.code).toBe('NOT_AVAILABLE');
    expect(error.details).toEqual({ soldOutNights: ['2027-03-11'] });
    // Cancelling one of them frees a unit again.
    const released = taken.map((r, i) => (i === 0 ? { ...r, status: 'cancelled' as const } : r));
    expect(() =>
      prepareReservation(smallCatalog, input(), { ...ctx, reservations: released }),
    ).not.toThrow();
  });
});

describe('reservationFingerprint', () => {
  it('is identical for identical payloads and differs when any field changes', () => {
    const base = input();
    expect(reservationFingerprint({ ...base })).toBe(reservationFingerprint(base));
    const variants: Partial<CreateReservationInput>[] = [
      { guests: 1 },
      { checkOut: '2027-03-13' },
      { roomTypeId: 'lis-001-r2' },
      { expectedTotalCents: base.expectedTotalCents + 1 },
      { participantId: '1a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d' },
    ];
    for (const change of variants) {
      expect(reservationFingerprint({ ...base, ...change })).not.toBe(reservationFingerprint(base));
    }
  });
});

describe('cancellation rules', () => {
  const reservation: Reservation = buildReservation(
    prepareReservation(smallCatalog, input(), ctx),
    {
      id: '9b2f5c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e',
      createdAt: '2027-03-01T09:00:00.000Z',
    },
  );

  it('computes the free-cancellation deadline from the policy', () => {
    expect(
      freeCancellationUntil(
        { type: 'free-cancellation', freeCancellationDaysBefore: 3 },
        '2027-03-10',
      ),
    ).toBe('2027-03-07');
    expect(freeCancellationUntil({ type: 'non-refundable' }, '2027-03-10')).toBeNull();
  });

  it('refunds the full total up to and including the deadline, nothing after', () => {
    expect(computeRefundCents(reservation, '2027-03-07')).toBe(reservation.price.totalCents);
    expect(computeRefundCents(reservation, '2027-03-08')).toBe(0);
    expect(
      computeRefundCents({ ...reservation, cancellationPolicy: { type: 'non-refundable' } }, TODAY),
    ).toBe(0);
  });

  it('cancels once and is idempotent afterwards', () => {
    const request = { participantId, now: '2027-03-02T10:00:00.000Z', today: '2027-03-02' };
    const cancelled = cancelReservation(reservation, request);
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      cancelledAt: request.now,
      refundCents: reservation.price.totalCents,
    });
    expect(cancelReservation(cancelled, { ...request, now: '2027-03-03T10:00:00.000Z' })).toBe(
      cancelled,
    );
  });

  it('refuses cancellation on or after check-in and hides other participants’ reservations', () => {
    expect(
      errorOf(() =>
        cancelReservation(reservation, { participantId, now: 'x', today: '2027-03-10' }),
      ).code,
    ).toBe('VALIDATION_FAILED');
    expect(
      errorOf(() =>
        cancelReservation(reservation, {
          participantId: '1a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
          now: 'x',
          today: TODAY,
        }),
      ).code,
    ).toBe('NOT_FOUND');
  });
});

describe('staysOverlap', () => {
  it('treats back-to-back stays as non-overlapping', () => {
    expect(
      staysOverlap(
        { checkIn: '2027-03-10', checkOut: '2027-03-12' },
        { checkIn: '2027-03-12', checkOut: '2027-03-14' },
      ),
    ).toBe(false);
    expect(
      staysOverlap(
        { checkIn: '2027-03-10', checkOut: '2027-03-12' },
        { checkIn: '2027-03-11', checkOut: '2027-03-12' },
      ),
    ).toBe(true);
    expect(
      staysOverlap(
        { checkIn: '2027-03-10', checkOut: '2027-03-20' },
        { checkIn: '2027-03-12', checkOut: '2027-03-13' },
      ),
    ).toBe(true);
  });
});
