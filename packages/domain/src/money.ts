import { CURRENCY } from '@stopover/contracts';

/** Integer EUR cents throughout. These helpers refuse anything that is not a safe integer. */

export function assertCents(value: number, label = 'amount'): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of cents, got ${value}`);
  }
}

export function sumCents(values: readonly number[]): number {
  let total = 0;
  for (const value of values) {
    assertCents(value);
    total += value;
  }
  assertCents(total, 'sum');
  return total;
}

/** `numerator / denominator` rounded half up, for non-negative integers. */
export function divideRoundHalfUp(numerator: number, denominator: number): number {
  assertCents(numerator, 'numerator');
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new RangeError(`denominator must be a positive integer, got ${denominator}`);
  }
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/** `amount × bps / 10 000`, rounded half up (e.g. a 9 % tax is 900 bps). */
export function applyBasisPoints(amountCents: number, bps: number): number {
  assertCents(amountCents);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) {
    throw new RangeError(`basis points must be an integer in [0, 10000], got ${bps}`);
  }
  return divideRoundHalfUp(amountCents * bps, 10_000);
}

export interface FormatMoneyOptions {
  locale?: string;
  /** Show "€120" instead of "€120.00" when there are no cents. Default true. */
  trimZeroCents?: boolean;
}

/** Formatting belongs at the UI edge; this is the one shared implementation. */
export function formatMoney(cents: number, options: FormatMoneyOptions = {}): string {
  assertCents(cents);
  const { locale = 'en-IE', trimZeroCents = true } = options;
  const fractionDigits = trimZeroCents && cents % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: CURRENCY,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(cents / 100);
}
