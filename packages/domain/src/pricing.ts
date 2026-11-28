import { CURRENCY, type NightlyRate, type PriceBreakdown } from '@stopover/contracts';
import { addDays } from './dates.js';
import { applyBasisPoints, assertCents, divideRoundHalfUp, sumCents } from './money.js';

export interface PriceStayInput {
  /** One entry per night, consecutive dates in order. */
  nightlyRates: readonly NightlyRate[];
  cleaningFeeCents: number;
  taxRateBps: number;
}

/**
 * The only place a stay price is computed. Taxes apply to room subtotal + cleaning fee and are
 * rounded once, half up, on the combined amount. `totalCents` is exactly what the guest pays.
 */
export function priceStay(input: PriceStayInput): PriceBreakdown {
  const { nightlyRates, cleaningFeeCents, taxRateBps } = input;
  if (nightlyRates.length === 0) throw new RangeError('A stay needs at least one night');
  nightlyRates.forEach((night, index) => {
    assertCents(night.rateCents, `rate for ${night.date}`);
    const previous = nightlyRates[index - 1];
    if (previous && addDays(previous.date, 1) !== night.date) {
      throw new RangeError(
        `Nightly rates must be consecutive: ${previous.date} then ${night.date}`,
      );
    }
  });
  assertCents(cleaningFeeCents, 'cleaningFeeCents');

  const roomSubtotalCents = sumCents(nightlyRates.map((night) => night.rateCents));
  const taxesCents = applyBasisPoints(roomSubtotalCents + cleaningFeeCents, taxRateBps);
  return {
    currency: CURRENCY,
    nights: nightlyRates.map((night) => ({ date: night.date, rateCents: night.rateCents })),
    nightCount: nightlyRates.length,
    roomSubtotalCents,
    cleaningFeeCents,
    taxRateBps,
    taxesCents,
    totalCents: roomSubtotalCents + cleaningFeeCents + taxesCents,
    averageNightlyRateCents: divideRoundHalfUp(roomSubtotalCents, nightlyRates.length),
  };
}
