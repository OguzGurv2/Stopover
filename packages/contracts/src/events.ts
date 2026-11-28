import { z } from 'zod';
import {
  centsSchema,
  dateTimeSchema,
  guestsSchema,
  isoDateSchema,
  slugIdSchema,
  uuidSchema,
} from './primitives.js';
import { searchSortSchema } from './search.js';

/**
 * Where an event came from. Analysis must never mix these silently:
 * - `demo-interaction`: a real click in the static demo (browser, IndexedDB)
 * - `simulated`: produced by the seeded experiment simulator
 * - `local-api`: recorded by the local NestJS API
 */
export const EVENT_SOURCES = ['demo-interaction', 'simulated', 'local-api'] as const;
export const eventSourceSchema = z.enum(EVENT_SOURCES);
export type EventSource = z.infer<typeof eventSourceSchema>;

export const EVENT_TYPES = [
  'search_performed',
  'stay_viewed',
  'reservation_created',
  'reservation_cancelled',
  'experiment_exposure',
] as const;
export const eventTypeSchema = z.enum(EVENT_TYPES);
export type EventType = z.infer<typeof eventTypeSchema>;

export const experimentContextSchema = z.strictObject({
  experimentKey: slugIdSchema,
  variantKey: slugIdSchema,
});
export type ExperimentContext = z.infer<typeof experimentContextSchema>;

const baseEventShape = {
  /** UUID chosen by the client; the dedupe key for at-least-once delivery. */
  eventId: uuidSchema,
  participantId: uuidSchema,
  occurredAt: dateTimeSchema,
  source: eventSourceSchema,
  /** Denormalised convenience; analysis joins on exposures by participant. */
  experiment: experimentContextSchema.optional(),
};

export const searchPerformedEventSchema = z.strictObject({
  ...baseEventShape,
  type: z.literal('search_performed'),
  properties: z.strictObject({
    destination: z.string(),
    checkIn: isoDateSchema.nullable(),
    checkOut: isoDateSchema.nullable(),
    guests: guestsSchema,
    sort: searchSortSchema,
    filterCount: z.int().min(0),
    resultCount: z.int().min(0),
  }),
});

export const stayViewedEventSchema = z.strictObject({
  ...baseEventShape,
  type: z.literal('stay_viewed'),
  properties: z.strictObject({
    accommodationId: slugIdSchema,
    /** 1-based rank in the result list, null when opened directly. */
    resultPosition: z.int().min(1).nullable(),
  }),
});

export const reservationCreatedEventSchema = z.strictObject({
  ...baseEventShape,
  type: z.literal('reservation_created'),
  properties: z.strictObject({
    reservationId: uuidSchema,
    accommodationId: slugIdSchema,
    roomTypeId: slugIdSchema,
    nightCount: z.int().min(1),
    totalCents: centsSchema,
  }),
});

export const reservationCancelledEventSchema = z.strictObject({
  ...baseEventShape,
  type: z.literal('reservation_cancelled'),
  properties: z.strictObject({
    reservationId: uuidSchema,
    refundCents: centsSchema,
  }),
});

export const experimentExposureEventSchema = z.strictObject({
  ...baseEventShape,
  type: z.literal('experiment_exposure'),
  properties: z.strictObject({
    experimentKey: slugIdSchema,
    variantKey: slugIdSchema,
    /** Where the variant was rendered, e.g. `search-results`. */
    surface: z.string().min(1).max(64),
  }),
});

export const productEventSchema = z.discriminatedUnion('type', [
  searchPerformedEventSchema,
  stayViewedEventSchema,
  reservationCreatedEventSchema,
  reservationCancelledEventSchema,
  experimentExposureEventSchema,
]);
export type ProductEvent = z.infer<typeof productEventSchema>;
export type ProductEventOf<T extends EventType> = Extract<ProductEvent, { type: T }>;

export const trackResultSchema = z.strictObject({
  accepted: z.int().min(0),
  /** Events whose `eventId` was already stored; not double counted. */
  duplicates: z.int().min(0),
});
export type TrackResult = z.infer<typeof trackResultSchema>;

export const eventListQuerySchema = z.strictObject({
  source: eventSourceSchema.optional(),
  types: z.array(eventTypeSchema).optional(),
  experimentKey: slugIdSchema.optional(),
  participantId: uuidSchema.optional(),
  limit: z.int().min(1).max(10_000).optional(),
});
export type EventListQuery = z.infer<typeof eventListQuerySchema>;
