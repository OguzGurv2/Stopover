import type { IsoDate } from '@stopover/contracts';
import { formatMoney, nightsBetween } from '@stopover/domain';

/**
 * Formatting at the UI edge. Dates are calendar dates, so they are formatted in UTC from their
 * parts; the visitor's time zone can never shift "12 March" to "11 March".
 */
const LOCALE = 'en-GB';

function utc(date: IsoDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

const SHORT_PARTS = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Built from parts so the output is the same on every ICU version ("Fri 12 Mar 2027"). */
function shortDate(date: IsoDate, withYear: boolean): string {
  const parts = SHORT_PARTS.formatToParts(utc(date));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  const text = `${part('weekday')} ${part('day')} ${part('month')}`;
  return withYear ? `${text} ${part('year')}` : text;
}

const LONG_PARTS = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const MONTH_YEAR = new Intl.DateTimeFormat(LOCALE, {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "Fri 12 Mar" */
export function formatDay(date: IsoDate): string {
  return shortDate(date, false);
}

/** "Fri 12 Mar 2027" */
export function formatDayWithYear(date: IsoDate): string {
  return shortDate(date, true);
}

/** "Friday 12 March 2027" */
export function formatLongDate(date: IsoDate): string {
  const parts = LONG_PARTS.formatToParts(utc(date));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
}

/** "March 2027" from "2027-03" */
export function formatMonth(yearMonth: string): string {
  return MONTH_YEAR.format(new Date(`${yearMonth}-01T00:00:00Z`));
}

/** "Fri 12 Mar – Mon 15 Mar" (the year only when the stay crosses into another year). */
export function formatStayDates(checkIn: IsoDate, checkOut: IsoDate): string {
  const crossesYear = checkIn.slice(0, 4) !== checkOut.slice(0, 4);
  const fmt = crossesYear ? formatDayWithYear : formatDay;
  return `${fmt(checkIn)} – ${fmt(checkOut)}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function formatNights(checkIn: IsoDate, checkOut: IsoDate): string {
  return plural(nightsBetween(checkIn, checkOut), 'night');
}

/** "€412.00" or "€412.50": always two decimals. Money is integer cents until here. */
export function money(cents: number): string {
  return formatMoney(cents);
}

/** Percentage from basis points: 1250 → "12.5%". */
export function percentFromBps(bps: number): string {
  const value = bps / 100;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

/** Words for a 1–10 review score. Thresholds are fixed and shown next to the number. */
export function scoreLabel(score: number): string {
  if (score >= 9) return 'Exceptional';
  if (score >= 8) return 'Excellent';
  if (score >= 7) return 'Very good';
  if (score >= 6) return 'Good';
  return 'Mixed';
}

/** One decimal, always: 9 → "9.0". */
export function formatScore(score: number): string {
  return score.toFixed(1);
}

/** Short booking reference shown to the guest, from the reservation UUID. */
export function bookingReference(reservationId: string): string {
  return reservationId.replace(/-/g, '').slice(0, 8).toUpperCase();
}
