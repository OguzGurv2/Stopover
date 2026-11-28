import { describe, expect, it } from 'vitest';
import {
  addDays,
  BOOKING_HORIZON_DAYS,
  dayOfWeek,
  enumerateNights,
  isValidIsoDate,
  MAX_STAY_NIGHTS,
  monthOf,
  nightsBetween,
  todayInTimeZone,
  toEpochDay,
  validateStayDates,
} from './dates.js';

describe('ISO date validation', () => {
  it.each([
    ['2027-03-01', true],
    ['2028-02-29', true], // leap year
    ['2027-02-29', false],
    ['2100-02-29', false], // century, not leap
    ['2000-02-29', true], // divisible by 400
    ['2027-13-01', false],
    ['2027-04-31', false],
    ['2027-3-1', false],
    ['2027-03-01T00:00:00Z', false],
    ['', false],
  ])('%s → %s', (input, valid) => {
    expect(isValidIsoDate(input)).toBe(valid);
  });

  it('throws on invalid input to arithmetic helpers', () => {
    expect(() => toEpochDay('2027-02-30')).toThrow(RangeError);
  });
});

describe('date arithmetic', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('is immune to DST: the night of the March clock change is one night', () => {
    expect(nightsBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(nightsBetween('2027-10-30', '2027-11-01')).toBe(2);
  });

  it('enumerates nights as the half-open interval [checkIn, checkOut)', () => {
    expect(enumerateNights('2027-02-27', '2027-03-02')).toEqual([
      '2027-02-27',
      '2027-02-28',
      '2027-03-01',
    ]);
    expect(enumerateNights('2027-03-01', '2027-03-01')).toEqual([]);
    expect(nightsBetween('2027-03-05', '2027-03-01')).toBe(-4);
  });

  it('knows weekdays and months', () => {
    expect(dayOfWeek('1970-01-01')).toBe(4); // Thursday
    expect(dayOfWeek('2026-11-28')).toBe(6); // Saturday
    expect(dayOfWeek('2027-01-03')).toBe(0); // Sunday
    expect(monthOf('2027-07-16')).toBe(7);
  });

  it('derives "today" in a given time zone from an instant', () => {
    const instant = new Date('2027-03-01T23:30:00Z');
    expect(todayInTimeZone(instant, 'UTC')).toBe('2027-03-01');
    expect(todayInTimeZone(instant, 'Europe/Amsterdam')).toBe('2027-03-02');
  });
});

describe('validateStayDates', () => {
  const today = '2027-03-01';
  const codes = (checkIn: string, checkOut: string) =>
    validateStayDates({ checkIn, checkOut }, { today }).map((i) => i.code);

  it('accepts a normal future stay and same-day check-in', () => {
    expect(codes('2027-03-10', '2027-03-13')).toEqual([]);
    expect(codes(today, '2027-03-02')).toEqual([]);
  });

  it('rejects check-out on or before check-in', () => {
    expect(codes('2027-03-10', '2027-03-10')).toEqual(['check-out-not-after-check-in']);
    expect(codes('2027-03-10', '2027-03-09')).toEqual(['check-out-not-after-check-in']);
  });

  it(`allows exactly ${MAX_STAY_NIGHTS} nights and rejects one more`, () => {
    expect(codes('2027-03-10', addDays('2027-03-10', MAX_STAY_NIGHTS))).toEqual([]);
    expect(codes('2027-03-10', addDays('2027-03-10', MAX_STAY_NIGHTS + 1))).toEqual([
      'stay-too-long',
    ]);
  });

  it('rejects check-in before the injected today', () => {
    expect(codes('2027-02-28', '2027-03-02')).toEqual(['check-in-in-past']);
  });

  it('enforces the booking horizon on check-out', () => {
    const limit = addDays(today, BOOKING_HORIZON_DAYS);
    expect(codes(addDays(limit, -2), limit)).toEqual([]);
    expect(codes(addDays(limit, -2), addDays(limit, 1))).toEqual(['beyond-booking-horizon']);
  });

  it('reports invalid dates per field and stops there', () => {
    expect(validateStayDates({ checkIn: 'soon', checkOut: '2027-02-30' }, { today })).toEqual([
      expect.objectContaining({ code: 'invalid-date', field: 'checkIn' }),
      expect.objectContaining({ code: 'invalid-date', field: 'checkOut' }),
    ]);
  });

  it('reports several rule violations together', () => {
    expect(codes('2027-02-01', '2027-03-15')).toEqual(['stay-too-long', 'check-in-in-past']);
  });
});
