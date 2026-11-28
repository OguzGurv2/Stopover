import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEARCH_QUERY,
  parseSearchParams,
  searchQuerySchema,
  serializeSearchQuery,
  type SearchQuery,
} from './index.js';

const full: SearchQuery = {
  destination: 'Lisbon',
  checkIn: '2027-03-12',
  checkOut: '2027-03-15',
  guests: 3,
  minTotalCents: 10_000,
  maxTotalCents: 60_000,
  minRating: 8,
  amenities: ['breakfast', 'wifi'],
  sort: 'price-asc',
  cursor: 'eyJ2IjoxfQ',
};

describe('search query URL serialisation', () => {
  it.each<[string, SearchQuery]>([
    ['defaults', DEFAULT_SEARCH_QUERY],
    ['every field set', full],
    ['dates only', { ...DEFAULT_SEARCH_QUERY, checkIn: '2027-01-30', checkOut: '2027-02-02' }],
    ['unicode destination', { ...DEFAULT_SEARCH_QUERY, destination: 'Príncipe Real & Co' }],
  ])('round-trips a canonical query: %s', (_, query) => {
    expect(searchQuerySchema.safeParse(query).success).toBe(true);
    const params = serializeSearchQuery(query);
    const { query: parsed, issues } = parseSearchParams(params.toString());
    expect(issues).toEqual([]);
    expect(parsed).toStrictEqual(query);
  });

  it('omits defaults and uses a fixed parameter order', () => {
    expect(serializeSearchQuery(DEFAULT_SEARCH_QUERY).toString()).toBe('');
    expect(serializeSearchQuery(full).toString()).toBe(
      'q=Lisbon&checkin=2027-03-12&checkout=2027-03-15&guests=3&min_total=100&max_total=600' +
        '&rating=8&amenities=breakfast%2Cwifi&sort=price-asc&cursor=eyJ2IjoxfQ',
    );
  });

  it('canonicalises amenity order so equal queries give identical URLs', () => {
    const a = serializeSearchQuery({ ...DEFAULT_SEARCH_QUERY, amenities: ['wifi', 'pool'] });
    const b = serializeSearchQuery({ ...DEFAULT_SEARCH_QUERY, amenities: ['pool', 'wifi'] });
    expect(a.toString()).toBe(b.toString());
  });

  it('accepts Next-style record input with array values', () => {
    const { query } = parseSearchParams({ q: ['Rome', 'ignored'], guests: '1' });
    expect(query.destination).toBe('Rome');
    expect(query.guests).toBe(1);
  });
});

describe('lenient URL parsing', () => {
  it('drops invalid values, reports each, and still returns a valid query', () => {
    const { query, issues } = parseSearchParams(
      'q=%20Paris%20&checkin=2027-02-30&checkout=2027-03-02&guests=99&rating=eleven' +
        '&amenities=wifi,hot-tub,wifi&sort=cheapest&min_total=50',
    );
    expect(query).toStrictEqual({
      ...DEFAULT_SEARCH_QUERY,
      destination: 'Paris',
      amenities: ['wifi'],
    });
    expect(issues.map((i) => i.param)).toEqual([
      'guests',
      'checkin',
      'min_total',
      'rating',
      'amenities',
      'sort',
    ]);
    expect(searchQuerySchema.safeParse(query).success).toBe(true);
  });

  it('rejects reversed dates and price sorting without dates', () => {
    const { query, issues } = parseSearchParams(
      'checkin=2027-03-05&checkout=2027-03-05&sort=price-desc',
    );
    expect(query.checkIn).toBeUndefined();
    expect(query.sort).toBe('recommended');
    expect(issues).toHaveLength(2);
  });

  it('ignores an inverted price range rather than guessing', () => {
    const { query, issues } = parseSearchParams(
      'checkin=2027-03-01&checkout=2027-03-03&min_total=500&max_total=100',
    );
    expect(query.minTotalCents).toBeUndefined();
    expect(query.maxTotalCents).toBeUndefined();
    expect(issues).toEqual([{ param: 'max_total', message: 'Price range was inverted; ignored' }]);
  });

  it('never throws on hostile input', () => {
    for (const raw of [
      '%',
      '&&&',
      'guests=-1',
      'guests=1e3',
      'q=' + 'x'.repeat(500),
      'cursor=' + 'y'.repeat(600),
    ]) {
      const { query } = parseSearchParams(raw);
      expect(searchQuerySchema.safeParse(query).success).toBe(true);
    }
  });
});

describe('searchQuerySchema business refinements', () => {
  const dated = { ...DEFAULT_SEARCH_QUERY, checkIn: '2027-03-01', checkOut: '2027-03-04' };

  it('requires both dates or neither', () => {
    expect(
      searchQuerySchema.safeParse({ ...DEFAULT_SEARCH_QUERY, checkIn: '2027-03-01' }).success,
    ).toBe(false);
  });

  it('requires check-out after check-in', () => {
    expect(searchQuerySchema.safeParse({ ...dated, checkOut: '2027-03-01' }).success).toBe(false);
  });

  it('requires dates for price filters and price sorts', () => {
    expect(
      searchQuerySchema.safeParse({ ...DEFAULT_SEARCH_QUERY, maxTotalCents: 10_000 }).success,
    ).toBe(false);
    expect(
      searchQuerySchema.safeParse({ ...DEFAULT_SEARCH_QUERY, sort: 'price-asc' }).success,
    ).toBe(false);
    expect(
      searchQuerySchema.safeParse({ ...dated, sort: 'price-asc', maxTotalCents: 10_000 }).success,
    ).toBe(true);
  });

  it('only accepts whole-euro price bounds and unique amenities', () => {
    expect(searchQuerySchema.safeParse({ ...dated, maxTotalCents: 10_050 }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ ...dated, amenities: ['wifi', 'wifi'] }).success).toBe(
      false,
    );
  });
});
