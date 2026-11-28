import { z } from 'zod';
import { cancellationPolicySchema } from './catalog.js';
import { priceBreakdownSchema } from './pricing.js';
import {
  centsSchema,
  dateTimeSchema,
  guestsSchema,
  isoDateSchema,
  slugIdSchema,
  uuidSchema,
} from './primitives.js';
import { refineStayDates } from './stay-dates.js';

/** Chosen by the client (a UUID is recommended). Same key + same payload replays the first result. */
export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,128}$/, 'Idempotency key must be 8–128 URL-safe characters');

/**
 * No personal data: a reservation is tied to the anonymous participant id only.
 * `expectedTotalCents` is the total the guest saw; a mismatch fails validation instead of
 * silently charging a different amount.
 */
export const createReservationInputSchema = z
  .strictObject({
    participantId: uuidSchema,
    accommodationId: slugIdSchema,
    roomTypeId: slugIdSchema,
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: guestsSchema,
    expectedTotalCents: centsSchema,
  })
  .superRefine(refineStayDates);
export type CreateReservationInput = z.infer<typeof createReservationInputSchema>;

export const RESERVATION_STATUSES = ['confirmed', 'cancelled'] as const;
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof reservationStatusSchema>;

export const reservationSchema = z.strictObject({
  id: uuidSchema,
  status: reservationStatusSchema,
  participantId: uuidSchema,
  accommodationId: slugIdSchema,
  roomTypeId: slugIdSchema,
  /** Snapshots taken at booking time so "my trips" needs no catalog lookups. */
  accommodationName: z.string(),
  roomTypeName: z.string(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  guests: guestsSchema,
  price: priceBreakdownSchema,
  cancellationPolicy: cancellationPolicySchema,
  freeCancellationUntil: isoDateSchema.nullable(),
  createdAt: dateTimeSchema,
  cancelledAt: dateTimeSchema.nullable(),
  /** Set on cancellation: full total inside the free window, otherwise 0. */
  refundCents: centsSchema.nullable(),
});
export type Reservation = z.infer<typeof reservationSchema>;

/** Cancelling an already-cancelled reservation returns it unchanged (naturally idempotent). */
export const cancelReservationInputSchema = z.strictObject({
  reservationId: uuidSchema,
  participantId: uuidSchema,
});
export type CancelReservationInput = z.infer<typeof cancelReservationInputSchema>;

export const listReservationsQuerySchema = z.strictObject({ participantId: uuidSchema });
export type ListReservationsQuery = z.infer<typeof listReservationsQuerySchema>;

export interface CreateReservationOptions {
  idempotencyKey: string;
  signal?: AbortSignal;
}
