import {
  availabilityRequestSchema,
  ServiceError,
  type AvailabilityRequest,
  type AvailabilityResponse,
  type Catalog,
  type IsoDate,
  type RoomAvailability,
  type RoomType,
} from '@stopover/contracts';
import { indexCatalog, requireAccommodation, requireDestination } from './catalog-index.js';
import type { DomainContext, ReservedStay } from './context.js';
import { enumerateNights, nightsBetween, validateStayDates } from './dates.js';
import { deriveNightlyInventory, deriveNightlyRate } from './inventory.js';
import { priceStay } from './pricing.js';
import { freeCancellationUntil } from './cancellation.js';

export interface NightInventory {
  date: IsoDate;
  /** Units free before this app's reservations (synthetic other guests already removed). */
  derivedUnits: number;
  /** Confirmed reservations from this app covering the night. */
  reservedUnits: number;
  /** `max(0, derivedUnits - reservedUnits)`. */
  unitsAvailable: number;
  rateCents: number;
}

export interface StayInventory {
  nights: NightInventory[];
  /** The bottleneck night decides: a stay needs one unit on every night. */
  unitsAvailable: number;
}

/** Confirmed reservations for `roomTypeId` that include the night of `date`. */
export function reservedUnitsOn(
  reservations: readonly ReservedStay[],
  roomTypeId: string,
  date: IsoDate,
): number {
  let count = 0;
  for (const r of reservations) {
    if (
      r.status === 'confirmed' &&
      r.roomTypeId === roomTypeId &&
      r.checkIn <= date &&
      date < r.checkOut
    )
      count++;
  }
  return count;
}

/** Derived inventory minus the reservation overlay, night by night, plus derived rates. */
export function getStayInventory(
  seed: number,
  roomType: Pick<RoomType, 'id' | 'baseRateCents' | 'baseInventory'>,
  checkIn: IsoDate,
  checkOut: IsoDate,
  reservations: readonly ReservedStay[] = [],
): StayInventory {
  const relevant = reservations.filter(
    (r) =>
      r.status === 'confirmed' &&
      r.roomTypeId === roomType.id &&
      r.checkIn < checkOut &&
      checkIn < r.checkOut,
  );
  const nights = enumerateNights(checkIn, checkOut).map((date): NightInventory => {
    const derivedUnits = deriveNightlyInventory(seed, roomType, date);
    const reservedUnits = reservedUnitsOn(relevant, roomType.id, date);
    return {
      date,
      derivedUnits,
      reservedUnits,
      unitsAvailable: Math.max(0, derivedUnits - reservedUnits),
      rateCents: deriveNightlyRate(seed, roomType, date),
    };
  });
  return {
    nights,
    unitsAvailable: nights.reduce(
      (min, n) => Math.min(min, n.unitsAvailable),
      Number.POSITIVE_INFINITY,
    ),
  };
}

/** Validates the request and answers per room type: available (with price), sold out, or too small. */
export function checkAvailability(
  catalog: Catalog,
  request: AvailabilityRequest,
  context: DomainContext,
): AvailabilityResponse {
  const parsed = availabilityRequestSchema.safeParse(request);
  if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
  const req = parsed.data;
  const dateIssues = validateStayDates(req, context);
  if (dateIssues.length > 0) {
    throw ServiceError.validation(dateIssues.map((i) => ({ path: i.field, message: i.message })));
  }

  const index = indexCatalog(catalog);
  const accommodation = requireAccommodation(index, req.accommodationId);
  const destination = requireDestination(index, accommodation.destinationId);
  let roomTypes = index.roomTypesByAccommodation.get(accommodation.id) ?? [];
  if (req.roomTypeId !== undefined) {
    roomTypes = roomTypes.filter((r) => r.id === req.roomTypeId);
    if (roomTypes.length === 0) {
      throw new ServiceError('NOT_FOUND', `No room type "${req.roomTypeId}" at this stay`, {
        details: { roomTypeId: req.roomTypeId },
      });
    }
  }

  const rooms = roomTypes.map((roomType): RoomAvailability => {
    const inventory = getStayInventory(
      context.seed,
      roomType,
      req.checkIn,
      req.checkOut,
      context.reservations,
    );
    const base = {
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      maxGuests: roomType.maxGuests,
    };
    if (roomType.maxGuests < req.guests) {
      return {
        ...base,
        status: 'exceeds-capacity',
        unitsAvailable: inventory.unitsAvailable,
        price: null,
      };
    }
    if (inventory.unitsAvailable < 1) {
      return { ...base, status: 'sold-out', unitsAvailable: 0, price: null };
    }
    return {
      ...base,
      status: 'available',
      unitsAvailable: inventory.unitsAvailable,
      price: priceStay({
        nightlyRates: inventory.nights.map((n) => ({ date: n.date, rateCents: n.rateCents })),
        cleaningFeeCents: accommodation.cleaningFeeCents,
        taxRateBps: destination.taxRateBps,
      }),
    };
  });

  return {
    accommodationId: accommodation.id,
    checkIn: req.checkIn,
    checkOut: req.checkOut,
    guests: req.guests,
    nightCount: nightsBetween(req.checkIn, req.checkOut),
    freeCancellationUntil: freeCancellationUntil(accommodation.cancellationPolicy, req.checkIn),
    rooms,
  };
}
