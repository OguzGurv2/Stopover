import { z } from 'zod';
import {
  basisPointsSchema,
  centsSchema,
  clockTimeSchema,
  isoDateSchema,
  MAX_GUESTS,
  slugIdSchema,
  yearMonthSchema,
} from './primitives.js';

export const AMENITY_CODES = [
  'wifi',
  'air-conditioning',
  'breakfast',
  'kitchen',
  'washing-machine',
  'workspace',
  'balcony',
  'parking',
  'ev-charging',
  'pool',
  'gym',
  'spa',
  'family-rooms',
  'pet-friendly',
  'wheelchair-accessible',
  'airport-shuttle',
] as const;
export const amenityCodeSchema = z.enum(AMENITY_CODES);
export type AmenityCode = z.infer<typeof amenityCodeSchema>;

export const AMENITY_LABELS: Readonly<Record<AmenityCode, string>> = {
  wifi: 'Wi-Fi',
  'air-conditioning': 'Air conditioning',
  breakfast: 'Breakfast available',
  kitchen: 'Kitchen',
  'washing-machine': 'Washing machine',
  workspace: 'Dedicated workspace',
  balcony: 'Balcony',
  parking: 'Parking',
  'ev-charging': 'EV charging',
  pool: 'Pool',
  gym: 'Gym',
  spa: 'Spa',
  'family-rooms': 'Family rooms',
  'pet-friendly': 'Pets allowed',
  'wheelchair-accessible': 'Step-free access',
  'airport-shuttle': 'Airport shuttle',
};

export const amenitySchema = z.strictObject({ code: amenityCodeSchema, label: z.string() });
export type Amenity = z.infer<typeof amenitySchema>;

/** All amenities in display order, for filter UIs. */
export const AMENITIES: readonly Amenity[] = AMENITY_CODES.map((code) => ({
  code,
  label: AMENITY_LABELS[code],
}));

export const PROPERTY_TYPES = ['hotel', 'apartment', 'guesthouse', 'hostel'] as const;
export const propertyTypeSchema = z.enum(PROPERTY_TYPES);
export type PropertyType = z.infer<typeof propertyTypeSchema>;

export const cancellationPolicySchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('free-cancellation'),
    /** Free cancellation until this many days before check-in (inclusive). */
    freeCancellationDaysBefore: z.int().min(1).max(30),
  }),
  z.strictObject({ type: z.literal('non-refundable') }),
]);
export type CancellationPolicy = z.infer<typeof cancellationPolicySchema>;

export const destinationSchema = z.strictObject({
  id: slugIdSchema,
  name: z.string().min(1),
  country: z.string().min(1),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  /** Synthetic tax rate applied to room subtotal + cleaning fee. */
  taxRateBps: basisPointsSchema,
  summary: z.string(),
});
export type Destination = z.infer<typeof destinationSchema>;

export const accommodationSchema = z.strictObject({
  id: slugIdSchema,
  destinationId: slugIdSchema,
  name: z.string().min(1),
  propertyType: propertyTypeSchema,
  /** Official-style star class for hotels; null for apartments, guesthouses and hostels. */
  starRating: z.int().min(1).max(5).nullable(),
  neighbourhood: z.string().min(1),
  description: z.string(),
  amenities: z.array(amenityCodeSchema),
  cancellationPolicy: cancellationPolicySchema,
  cleaningFeeCents: centsSchema,
  checkInFrom: clockTimeSchema,
  checkOutUntil: clockTimeSchema,
  /** Mean of `reviews[].rating` rounded to one decimal; null when there are no reviews. */
  ratingAverage: z.number().min(1).max(10).nullable(),
  reviewCount: z.int().min(0),
});
export type Accommodation = z.infer<typeof accommodationSchema>;

export const roomTypeSchema = z.strictObject({
  id: slugIdSchema,
  accommodationId: slugIdSchema,
  name: z.string().min(1),
  description: z.string(),
  maxGuests: z.int().min(1).max(MAX_GUESTS),
  bedConfiguration: z.string().min(1),
  sizeSqm: z.int().positive(),
  /** Baseline nightly rate; the actual rate per date is derived in `@stopover/domain`. */
  baseRateCents: centsSchema.positive(),
  /** Units of this room type the property has; nightly availability is derived from it. */
  baseInventory: z.int().min(1).max(50),
});
export type RoomType = z.infer<typeof roomTypeSchema>;

export const TRAVELLER_TYPES = ['solo', 'couple', 'family', 'friends', 'business'] as const;

export const reviewSchema = z.strictObject({
  id: slugIdSchema,
  accommodationId: slugIdSchema,
  /** Fictional first name only. */
  reviewerFirstName: z.string().min(1),
  travellerType: z.enum(TRAVELLER_TYPES),
  rating: z.int().min(1).max(10),
  title: z.string().min(1),
  body: z.string().min(1),
  stayedIn: yearMonthSchema,
  publishedOn: isoDateSchema,
});
export type Review = z.infer<typeof reviewSchema>;

/** The committed synthetic catalog (see `fixtures/`). */
export const catalogSchema = z.strictObject({
  destinations: z.array(destinationSchema),
  accommodations: z.array(accommodationSchema),
  roomTypes: z.array(roomTypeSchema),
  reviews: z.array(reviewSchema),
});
export type Catalog = z.infer<typeof catalogSchema>;

/** What a search result card needs. */
export const accommodationSummarySchema = accommodationSchema
  .omit({ description: true, checkInFrom: true, checkOutUntil: true })
  .extend({ destinationName: z.string() });
export type AccommodationSummary = z.infer<typeof accommodationSummarySchema>;

/** What the stay details page needs. Reviews are newest first. */
export const accommodationDetailSchema = accommodationSchema.extend({
  destination: destinationSchema,
  roomTypes: z.array(roomTypeSchema).min(1),
  reviews: z.array(reviewSchema),
});
export type AccommodationDetail = z.infer<typeof accommodationDetailSchema>;
