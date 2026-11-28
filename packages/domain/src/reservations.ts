import {
  createReservationInputSchema,
  ServiceError,
  type Accommodation,
  type Catalog,
  type CreateReservationInput,
  type IsoDate,
  type PriceBreakdown,
  type PriceChangedDetails,
  type Reservation,
  type RoomType,
  type ValidationIssue,
} from '@stopover/contracts';
import { getStayInventory } from './availability.js';
import { indexCatalog, requireAccommodation, requireDestination } from './catalog-index.js';
import type { DomainContext } from './context.js';
import { computeRefundCents, freeCancellationUntil } from './cancellation.js';
import { validateStayDates } from './dates.js';
import { priceStay } from './pricing.js';

/** Half-open intervals overlap when each starts before the other ends. */
export function staysOverlap(
  a: { checkIn: IsoDate; checkOut: IsoDate },
  b: { checkIn: IsoDate; checkOut: IsoDate },
): boolean {
  return a.checkIn < b.checkOut && b.checkIn < a.checkOut;
}

/**
 * Canonical string of the payload an idempotency key is bound to. Same key + same fingerprint
 * replays; same key + different fingerprint is `IDEMPOTENCY_KEY_REUSED`. Both adapters use this.
 */
export function reservationFingerprint(input: CreateReservationInput): string {
  return [
    input.participantId,
    input.accommodationId,
    input.roomTypeId,
    input.checkIn,
    input.checkOut,
    String(input.guests),
    String(input.expectedTotalCents),
  ].join('|');
}

export interface PreparedReservation {
  input: CreateReservationInput;
  accommodation: Accommodation;
  roomType: RoomType;
  price: PriceBreakdown;
  freeCancellationUntil: IsoDate | null;
  /** Units free on the bottleneck night before this reservation. */
  unitsAvailable: number;
}

/**
 * Applies every reservation rule except the atomic write: schema, existence, dates relative to
 * `today`, capacity, availability on every night and the price the guest was shown.
 *
 * Throws `VALIDATION_FAILED`, `NOT_FOUND`, `NOT_AVAILABLE` or `PRICE_CHANGED` (the current total
 * differs from `expectedTotalCents`; details carry the new breakdown). Callers still need an atomic
 * check-and-decrement (a DB transaction in the API; a single IndexedDB transaction in the
 * demo) and map a lost race to `RESERVATION_CONFLICT`.
 */
export function prepareReservation(
  catalog: Catalog,
  input: CreateReservationInput,
  context: DomainContext,
): PreparedReservation {
  const parsed = createReservationInputSchema.safeParse(input);
  if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
  const req = parsed.data;

  const index = indexCatalog(catalog);
  const accommodation = requireAccommodation(index, req.accommodationId);
  const roomType = index.roomTypesById.get(req.roomTypeId);
  if (!roomType || roomType.accommodationId !== accommodation.id) {
    throw new ServiceError('NOT_FOUND', `No room type "${req.roomTypeId}" at this stay`, {
      details: { roomTypeId: req.roomTypeId },
    });
  }

  const issues: ValidationIssue[] = validateStayDates(req, context).map((i) => ({
    path: i.field,
    message: i.message,
  }));
  if (req.guests > roomType.maxGuests) {
    issues.push({ path: 'guests', message: `${roomType.name} sleeps up to ${roomType.maxGuests}` });
  }
  if (issues.length > 0) throw ServiceError.validation(issues);

  const inventory = getStayInventory(
    context.seed,
    roomType,
    req.checkIn,
    req.checkOut,
    context.reservations,
  );
  if (inventory.unitsAvailable < 1) {
    throw new ServiceError(
      'NOT_AVAILABLE',
      `${roomType.name} is not available for every night of this stay`,
      {
        details: {
          soldOutNights: inventory.nights.filter((n) => n.unitsAvailable < 1).map((n) => n.date),
        },
      },
    );
  }

  const price = priceStay({
    nightlyRates: inventory.nights.map((n) => ({ date: n.date, rateCents: n.rateCents })),
    cleaningFeeCents: accommodation.cleaningFeeCents,
    taxRateBps: requireDestination(index, accommodation.destinationId).taxRateBps,
  });
  if (price.totalCents !== req.expectedTotalCents) {
    const details: PriceChangedDetails = { expectedTotalCents: req.expectedTotalCents, price };
    throw new ServiceError(
      'PRICE_CHANGED',
      'The total for this stay has changed; confirm the new total before reserving',
      { details },
    );
  }

  return {
    input: req,
    accommodation,
    roomType,
    price,
    freeCancellationUntil: freeCancellationUntil(accommodation.cancellationPolicy, req.checkIn),
    unitsAvailable: inventory.unitsAvailable,
  };
}

/** Builds the stored record once the adapter has committed the inventory decrement. */
export function buildReservation(
  prepared: PreparedReservation,
  identity: { id: string; createdAt: string },
): Reservation {
  const { input, accommodation, roomType } = prepared;
  return {
    id: identity.id,
    status: 'confirmed',
    participantId: input.participantId,
    accommodationId: accommodation.id,
    roomTypeId: roomType.id,
    accommodationName: accommodation.name,
    roomTypeName: roomType.name,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    guests: input.guests,
    price: prepared.price,
    cancellationPolicy: accommodation.cancellationPolicy,
    freeCancellationUntil: prepared.freeCancellationUntil,
    createdAt: identity.createdAt,
    cancelledAt: null,
    refundCents: null,
  };
}

/**
 * Cancels a reservation. Idempotent: an already-cancelled reservation is returned unchanged.
 * Ownership is by anonymous participant id; this is not authentication.
 */
export function cancelReservation(
  reservation: Reservation,
  request: { participantId: string; now: string; today: IsoDate },
): Reservation {
  if (reservation.participantId !== request.participantId) {
    // Same answer as "does not exist" so ids cannot be probed.
    throw new ServiceError('NOT_FOUND', 'No such reservation', {
      details: { reservationId: reservation.id },
    });
  }
  if (reservation.status === 'cancelled') return reservation;
  if (reservation.checkIn <= request.today) {
    throw ServiceError.validation(
      [
        {
          path: 'reservationId',
          message: 'A stay cannot be cancelled on or after its check-in date',
        },
      ],
      'Stay already started',
    );
  }
  return {
    ...reservation,
    status: 'cancelled',
    cancelledAt: request.now,
    refundCents: computeRefundCents(reservation, request.today),
  };
}
