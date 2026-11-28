import { isIsoDate, type IsoDate } from '@stopover/contracts';

/**
 * Stay dates are calendar dates (`YYYY-MM-DD`) with no time zone. A stay is the half-open
 * interval [checkIn, checkOut): a night "on" a date is the night starting that evening.
 * Arithmetic uses UTC epoch days, so DST and the host time zone never matter.
 */

export const MAX_STAY_NIGHTS = 30;
/** Check-out may be at most this many days after `today`. */
export const BOOKING_HORIZON_DAYS = 180;

const MS_PER_DAY = 86_400_000;

export { isIsoDate as isValidIsoDate };

/** Days since 1970-01-01. Throws on an invalid date. */
export function toEpochDay(date: IsoDate): number {
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date "${date}"`);
  return (
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) /
    MS_PER_DAY
  );
}

export function fromEpochDay(epochDay: number): IsoDate {
  if (!Number.isInteger(epochDay))
    throw new RangeError(`Epoch day must be an integer: ${epochDay}`);
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromEpochDay(toEpochDay(date) + days);
}

/** Number of nights in [checkIn, checkOut). Negative when check-out precedes check-in. */
export function nightsBetween(checkIn: IsoDate, checkOut: IsoDate): number {
  return toEpochDay(checkOut) - toEpochDay(checkIn);
}

/** Each night of the stay, i.e. every date in [checkIn, checkOut). Empty if not after. */
export function enumerateNights(checkIn: IsoDate, checkOut: IsoDate): IsoDate[] {
  const start = toEpochDay(checkIn);
  const end = toEpochDay(checkOut);
  const nights: IsoDate[] = [];
  for (let day = start; day < end; day++) nights.push(fromEpochDay(day));
  return nights;
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(date: IsoDate): number {
  return (toEpochDay(date) + 4) % 7; // 1970-01-01 was a Thursday
}

/** 1 = January … 12 = December. */
export function monthOf(date: IsoDate): number {
  if (!isIsoDate(date)) throw new RangeError(`Invalid ISO date "${date}"`);
  return Number(date.slice(5, 7));
}

/** Today's calendar date in a given IANA time zone (for injecting `today` at the edges). */
export function todayInTimeZone(now: Date, timeZone: string): IsoDate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export type StayDateIssueCode =
  | 'invalid-date'
  | 'check-out-not-after-check-in'
  | 'stay-too-long'
  | 'check-in-in-past'
  | 'beyond-booking-horizon';

export interface StayDateIssue {
  code: StayDateIssueCode;
  field: 'checkIn' | 'checkOut';
  message: string;
}

/**
 * Business rules for a requested stay relative to an injected `today` (never read the clock
 * here). Same-day check-in is allowed. Returns every issue so forms can show them together.
 */
export function validateStayDates(
  stay: { checkIn: string; checkOut: string },
  context: { today: IsoDate },
): StayDateIssue[] {
  const issues: StayDateIssue[] = [];
  if (!isIsoDate(stay.checkIn)) {
    issues.push({
      code: 'invalid-date',
      field: 'checkIn',
      message: 'Check-in is not a valid date',
    });
  }
  if (!isIsoDate(stay.checkOut)) {
    issues.push({
      code: 'invalid-date',
      field: 'checkOut',
      message: 'Check-out is not a valid date',
    });
  }
  if (issues.length > 0) return issues;

  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  if (nights < 1) {
    issues.push({
      code: 'check-out-not-after-check-in',
      field: 'checkOut',
      message: 'Check-out must be after check-in',
    });
  } else if (nights > MAX_STAY_NIGHTS) {
    issues.push({
      code: 'stay-too-long',
      field: 'checkOut',
      message: `Stays are limited to ${MAX_STAY_NIGHTS} nights`,
    });
  }
  if (stay.checkIn < context.today) {
    issues.push({
      code: 'check-in-in-past',
      field: 'checkIn',
      message: 'Check-in cannot be in the past',
    });
  }
  if (stay.checkOut > addDays(context.today, BOOKING_HORIZON_DAYS)) {
    issues.push({
      code: 'beyond-booking-horizon',
      field: 'checkOut',
      message: `Bookings open up to ${BOOKING_HORIZON_DAYS} days ahead`,
    });
  }
  return issues;
}
