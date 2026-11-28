import { describe, expect, it } from 'vitest';
import {
  bookingReference,
  formatLongDate,
  formatStayDates,
  percentFromBps,
  plural,
  scoreLabel,
} from './format';
import { normaliseBasePath, routes } from './routes';

describe('format', () => {
  it('formats stay dates without time-zone drift and adds the year only across years', () => {
    expect(formatStayDates('2027-03-12', '2027-03-15')).toBe('Fri 12 Mar – Mon 15 Mar');
    expect(formatStayDates('2026-12-30', '2027-01-02')).toBe('Wed 30 Dec 2026 – Sat 2 Jan 2027');
    expect(formatLongDate('2027-03-12')).toBe('Friday 12 March 2027');
  });

  it('pluralises, formats tax rates and score words', () => {
    expect(plural(1, 'night')).toBe('1 night');
    expect(plural(3, 'night')).toBe('3 nights');
    expect(percentFromBps(1250)).toBe('12.5%');
    expect(percentFromBps(600)).toBe('6%');
    expect(scoreLabel(9)).toBe('Exceptional');
    expect(scoreLabel(7.9)).toBe('Very good');
  });

  it('derives a short booking reference', () => {
    expect(bookingReference('9b2f5c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e')).toBe('9B2F5C1E');
  });
});

describe('routes', () => {
  it('builds trailing-slash URLs that carry stay dates and non-default guests', () => {
    expect(routes.stay('lis-003')).toBe('/stays/lis-003/');
    expect(
      routes.stay('lis-003', { checkIn: '2027-03-12', checkOut: '2027-03-15', guests: 2 }),
    ).toBe('/stays/lis-003/?checkin=2027-03-12&checkout=2027-03-15');
    expect(
      routes.book('lis-003', 'lis-003-r2', {
        checkIn: '2027-03-12',
        checkOut: '2027-03-15',
        guests: 3,
      }),
    ).toBe('/stays/lis-003/book/?room=lis-003-r2&checkin=2027-03-12&checkout=2027-03-15&guests=3');
    expect(routes.search({ destination: 'Lisbon' })).toBe('/?q=Lisbon');
    expect(routes.search()).toBe('/');
  });

  it('normalises the base path', () => {
    expect(normaliseBasePath(undefined)).toBe('');
    expect(normaliseBasePath('stopover/')).toBe('/stopover');
    expect(normaliseBasePath('/stopover')).toBe('/stopover');
  });
});
