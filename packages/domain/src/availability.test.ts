import { describe, expect, it } from 'vitest';
import { ServiceError } from '@stopover/contracts';
import { SEED, smallCatalog, TODAY } from '../test/small-catalog.js';
import { checkAvailability, getStayInventory, reservedUnitsOn } from './availability.js';
import type { ReservedStay } from './context.js';
import { enumerateNights } from './dates.js';
import { deriveNightlyInventory } from './inventory.js';

const family = smallCatalog.roomTypes.find((r) => r.id === 'lis-001-r2')!;
const stay = { checkIn: '2027-03-10', checkOut: '2027-03-13' };

/** Reservations that take every derived unit of `roomTypeId` on `date`. */
function fillNight(roomType: typeof family, date: string): ReservedStay[] {
  const units = deriveNightlyInventory(SEED, roomType, date);
  return Array.from({ length: units }, () => ({
    roomTypeId: roomType.id,
    checkIn: date,
    checkOut: enumerateNights(date, '2099-01-01')[1]!,
    status: 'confirmed' as const,
  }));
}

describe('reservation overlay', () => {
  const overlay: ReservedStay[] = [
    {
      roomTypeId: 'lis-001-r2',
      checkIn: '2027-03-10',
      checkOut: '2027-03-12',
      status: 'confirmed',
    },
    {
      roomTypeId: 'lis-001-r2',
      checkIn: '2027-03-11',
      checkOut: '2027-03-13',
      status: 'cancelled',
    },
    {
      roomTypeId: 'lis-001-r1',
      checkIn: '2027-03-10',
      checkOut: '2027-03-13',
      status: 'confirmed',
    },
  ];

  it('counts confirmed reservations covering a night, half-open', () => {
    expect(reservedUnitsOn(overlay, 'lis-001-r2', '2027-03-10')).toBe(1);
    expect(reservedUnitsOn(overlay, 'lis-001-r2', '2027-03-11')).toBe(1); // cancelled one ignored
    expect(reservedUnitsOn(overlay, 'lis-001-r2', '2027-03-12')).toBe(0); // check-out day is free
  });

  it('subtracts the overlay from derived inventory and never goes negative', () => {
    const base = getStayInventory(SEED, family, stay.checkIn, stay.checkOut);
    const withOverlay = getStayInventory(SEED, family, stay.checkIn, stay.checkOut, overlay);
    withOverlay.nights.forEach((night, i) => {
      expect(night.derivedUnits).toBe(base.nights[i]!.derivedUnits);
      expect(night.unitsAvailable).toBe(Math.max(0, night.derivedUnits - night.reservedUnits));
    });
    expect(withOverlay.unitsAvailable).toBe(
      Math.min(...withOverlay.nights.map((n) => n.unitsAvailable)),
    );
  });

  it('one fully booked night makes the whole stay unavailable', () => {
    const overlayFull = fillNight(family, '2027-03-11');
    expect(
      getStayInventory(SEED, family, stay.checkIn, stay.checkOut, overlayFull).unitsAvailable,
    ).toBe(0);
    // A stay that checks out on the full night is unaffected.
    const before = getStayInventory(SEED, family, '2027-03-10', '2027-03-11', overlayFull);
    expect(before.unitsAvailable).toBe(deriveNightlyInventory(SEED, family, '2027-03-10'));
  });
});

describe('checkAvailability', () => {
  const ctx = { seed: SEED, today: TODAY };

  it('reports each room type with status, units and a price only when bookable', () => {
    const result = checkAvailability(
      smallCatalog,
      { accommodationId: 'lis-001', ...stay, guests: 3 },
      ctx,
    );
    expect(result.nightCount).toBe(3);
    expect(result.freeCancellationUntil).toBe('2027-03-07');
    const [double, fam] = result.rooms;
    expect(double).toMatchObject({
      roomTypeId: 'lis-001-r1',
      status: 'exceeds-capacity',
      price: null,
    });
    if (fam!.status === 'available') {
      expect(fam!.price?.nightCount).toBe(3);
      expect(fam!.unitsAvailable).toBeGreaterThan(0);
    } else {
      expect(fam).toMatchObject({ status: 'sold-out', unitsAvailable: 0, price: null });
    }
  });

  it('turns sold-out when the overlay takes the last unit', () => {
    const result = checkAvailability(
      smallCatalog,
      { accommodationId: 'lis-001', ...stay, guests: 2, roomTypeId: 'lis-001-r2' },
      { ...ctx, reservations: fillNight(family, '2027-03-12') },
    );
    expect(result.rooms).toEqual([
      expect.objectContaining({ roomTypeId: 'lis-001-r2', status: 'sold-out', price: null }),
    ]);
  });

  it('has no free-cancellation date for non-refundable stays', () => {
    const result = checkAvailability(
      smallCatalog,
      { accommodationId: 'lis-002', ...stay, guests: 2 },
      ctx,
    );
    expect(result.freeCancellationUntil).toBeNull();
  });

  it.each([
    [{ accommodationId: 'nope-001', ...stay, guests: 2 }, 'NOT_FOUND'],
    [{ accommodationId: 'lis-001', ...stay, guests: 2, roomTypeId: 'ams-001-r1' }, 'NOT_FOUND'],
    [
      { accommodationId: 'lis-001', checkIn: '2027-02-20', checkOut: '2027-02-22', guests: 2 },
      'VALIDATION_FAILED',
    ],
    [
      { accommodationId: 'lis-001', checkIn: '2027-03-10', checkOut: '2027-03-10', guests: 2 },
      'VALIDATION_FAILED',
    ],
    [{ accommodationId: 'lis-001', ...stay, guests: 0 }, 'VALIDATION_FAILED'],
  ])('rejects %j with %s', (request, code) => {
    let error: unknown;
    try {
      checkAvailability(smallCatalog, request, ctx);
    } catch (e) {
      error = e;
    }
    expect(ServiceError.is(error) && error.code).toBe(code);
  });
});
