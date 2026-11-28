import { z } from 'zod';

/** Maximum guests in one reservation. Matches the largest room type in the catalog. */
export const MAX_GUESTS = 6;

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * True when `value` is a real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30).
 * Stay dates are plain calendar dates: no time zone is ever attached to them.
 */
export function isIsoDate(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1970 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Calendar date `YYYY-MM-DD`. Stay intervals are half-open: `[checkIn, checkOut)`. */
export const isoDateSchema = z
  .string()
  .refine(isIsoDate, { message: 'Expected a calendar date in YYYY-MM-DD format' });
export type IsoDate = z.infer<typeof isoDateSchema>;

/** Calendar month `YYYY-MM`. */
export const yearMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');

/** Instant in time, ISO 8601 UTC (`Date.prototype.toISOString()` output). */
export const dateTimeSchema = z.iso.datetime();

/** Local wall-clock time `HH:MM` (used for check-in/check-out hours). */
export const clockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM');

/** Catalog identifiers: lower-case kebab slugs such as `ams-004-r2`. */
export const slugIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Expected a lower-case kebab-case identifier');

export const uuidSchema = z.uuid();

/** Money is always an integer number of EUR cents. Format only at the UI edge. */
export const centsSchema = z.int().min(0);
export type Cents = z.infer<typeof centsSchema>;

export const CURRENCY = 'EUR';
export const currencySchema = z.literal(CURRENCY);

/** Basis points: 10 000 = 100 %. Used for tax rates, traffic allocation and rollouts. */
export const basisPointsSchema = z.int().min(0).max(10_000);

export const guestsSchema = z.int().min(1).max(MAX_GUESTS);

/** Options accepted by every service method. */
export interface CallOptions {
  /** Aborts the call. Adapters compose this with their own timeout signal. */
  signal?: AbortSignal;
}
