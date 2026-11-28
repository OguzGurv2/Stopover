import { z } from 'zod';
import { priceBreakdownSchema } from './pricing.js';
import { guestsSchema, isoDateSchema, slugIdSchema } from './primitives.js';
import { refineStayDates } from './stay-dates.js';

export const availabilityRequestSchema = z
  .strictObject({
    accommodationId: slugIdSchema,
    checkIn: isoDateSchema,
    checkOut: isoDateSchema,
    guests: guestsSchema,
    /** Limit the answer to one room type (used right before reserving). */
    roomTypeId: slugIdSchema.optional(),
  })
  .superRefine(refineStayDates);
export type AvailabilityRequest = z.infer<typeof availabilityRequestSchema>;

export const ROOM_AVAILABILITY_STATUSES = ['available', 'sold-out', 'exceeds-capacity'] as const;

export const roomAvailabilitySchema = z.strictObject({
  roomTypeId: slugIdSchema,
  roomTypeName: z.string(),
  maxGuests: guestsSchema,
  status: z.enum(ROOM_AVAILABILITY_STATUSES),
  /** Minimum free units across all nights of the stay. */
  unitsAvailable: z.int().min(0),
  /** Present only when `status === 'available'`. */
  price: priceBreakdownSchema.nullable(),
});
export type RoomAvailability = z.infer<typeof roomAvailabilitySchema>;

export const availabilityResponseSchema = z.strictObject({
  accommodationId: slugIdSchema,
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  guests: guestsSchema,
  nightCount: z.int().min(1),
  /** Last date a cancellation is free; null for non-refundable stays. */
  freeCancellationUntil: isoDateSchema.nullable(),
  rooms: z.array(roomAvailabilitySchema),
});
export type AvailabilityResponse = z.infer<typeof availabilityResponseSchema>;
