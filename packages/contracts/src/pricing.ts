import { z } from 'zod';
import { basisPointsSchema, centsSchema, currencySchema, isoDateSchema } from './primitives.js';

export const nightlyRateSchema = z.strictObject({
  /** The night starting on this date. */
  date: isoDateSchema,
  rateCents: centsSchema,
});
export type NightlyRate = z.infer<typeof nightlyRateSchema>;

/**
 * Every price shown to a user comes from one of these, produced by `priceStay()` in
 * `@stopover/domain`. `totalCents` is what the guest pays; nothing is added later.
 */
export const priceBreakdownSchema = z.strictObject({
  currency: currencySchema,
  nights: z.array(nightlyRateSchema).min(1),
  nightCount: z.int().min(1),
  roomSubtotalCents: centsSchema,
  cleaningFeeCents: centsSchema,
  taxRateBps: basisPointsSchema,
  taxesCents: centsSchema,
  totalCents: centsSchema,
  /** `roomSubtotalCents / nightCount`, rounded half up. Display only. */
  averageNightlyRateCents: centsSchema,
});
export type PriceBreakdown = z.infer<typeof priceBreakdownSchema>;
