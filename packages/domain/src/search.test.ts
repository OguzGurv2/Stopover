import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEARCH_QUERY,
  ServiceError,
  type SearchQuery,
  type SearchResultPage,
  type SearchSort,
} from '@stopover/contracts';
import { SEED, smallCatalog, TODAY } from '../test/small-catalog.js';
import type { ReservedStay } from './context.js';
import { deriveNightlyInventory } from './inventory.js';
import { searchStays, type SearchContext } from './search.js';
import { normalizeText } from './text.js';

const ctx: SearchContext = { seed: SEED, today: TODAY };
const dates = { checkIn: '2027-03-10', checkOut: '2027-03-12' };
const q = (overrides: Partial<SearchQuery> = {}): SearchQuery => ({
  ...DEFAULT_SEARCH_QUERY,
  ...overrides,
});
const ids = (page: SearchResultPage) => page.items.map((i) => i.accommodation.id);

function errorCode(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return ServiceError.is(e) ? e.code : 'non-service-error';
  }
  return undefined;
}

/** Follows nextCursor to the end and returns every id in order. */
function collectAll(query: SearchQuery, context: SearchContext): string[] {
  const all: string[] = [];
  let cursor: string | undefined;
  for (let guard = 0; guard < 50; guard++) {
    const page = searchStays(smallCatalog, { ...query, ...(cursor ? { cursor } : {}) }, context);
    all.push(...ids(page));
    if (page.nextCursor === null) return all;
    cursor = page.nextCursor;
  }
  throw new Error('pagination did not terminate');
}

describe('searchStays filtering', () => {
  it('without dates lists matching stays with no price', () => {
    const page = searchStays(smallCatalog, q(), ctx);
    expect(page.total).toBe(5);
    expect(page.items.every((i) => i.offer === null)).toBe(true);
  });

  it('matches destination text accent- and case-insensitively, word by word', () => {
    expect(normalizeText('  Príncipe REAL ')).toBe('principe real');
    expect(ids(searchStays(smallCatalog, q({ destination: 'lisbon' }), ctx)).sort()).toEqual([
      'lis-001',
      'lis-002',
      'lis-003',
    ]);
    expect(ids(searchStays(smallCatalog, q({ destination: 'principe' }), ctx))).toEqual([
      'lis-001',
    ]);
    expect(ids(searchStays(smallCatalog, q({ destination: 'netherlands pijp' }), ctx))).toEqual([
      'ams-002',
    ]);
    expect(searchStays(smallCatalog, q({ destination: 'Reykjavik' }), ctx).total).toBe(0);
  });

  it('requires a room type that sleeps the whole party', () => {
    expect(ids(searchStays(smallCatalog, q({ guests: 4 }), ctx))).toEqual(['lis-001']);
    expect(searchStays(smallCatalog, q({ guests: 5 }), ctx).total).toBe(0);
  });

  it('filters by minimum rating (excluding unrated) and by every requested amenity', () => {
    expect(ids(searchStays(smallCatalog, q({ minRating: 8, sort: 'rating-desc' }), ctx))).toEqual([
      'lis-002',
      'ams-001',
      'lis-001',
    ]);
    expect(
      ids(searchStays(smallCatalog, q({ amenities: ['breakfast', 'wifi'] }), ctx)).sort(),
    ).toEqual(['ams-001', 'lis-001']);
    expect(searchStays(smallCatalog, q({ amenities: ['pool'] }), ctx).total).toBe(0);
  });

  it('with dates quotes the cheapest bookable fitting room and filters on the stay total', () => {
    const page = searchStays(smallCatalog, q({ ...dates, sort: 'price-asc' }), ctx);
    for (const item of page.items) {
      expect(item.offer).not.toBeNull();
      expect(item.offer!.price.nightCount).toBe(2);
      expect(item.offer!.unitsAvailable).toBeGreaterThan(0);
    }
    const totals = page.items.map((i) => i.offer!.price.totalCents);
    expect(totals).toEqual([...totals].sort((a, b) => a - b));

    const [cheapest, ...rest] = totals;
    const max = Math.floor(cheapest! / 100) * 100 + 100;
    const filtered = searchStays(smallCatalog, q({ ...dates, maxTotalCents: max }), ctx);
    expect(filtered.items.every((i) => i.offer!.price.totalCents <= max)).toBe(true);
    expect(filtered.total).toBeLessThan(rest.length + 1);
  });

  it('drops a stay once the reservation overlay takes its last fitting room', () => {
    const apartment = smallCatalog.roomTypes.find((r) => r.id === 'lis-002-r1')!;
    const before = searchStays(smallCatalog, q({ ...dates, guests: 3 }), ctx);
    const overlay: ReservedStay[] = ['2027-03-10', '2027-03-11'].flatMap((date) =>
      Array.from({ length: deriveNightlyInventory(SEED, apartment, date) }, () => ({
        roomTypeId: apartment.id,
        checkIn: date,
        checkOut: date === '2027-03-10' ? '2027-03-11' : '2027-03-12',
        status: 'confirmed' as const,
      })),
    );
    const after = searchStays(smallCatalog, q({ ...dates, guests: 3 }), {
      ...ctx,
      reservations: overlay,
    });
    expect(ids(after)).not.toContain('lis-002');
    expect(ids(after)).toEqual(ids(before).filter((id) => id !== 'lis-002'));
  });
});

describe('searchStays sorting', () => {
  it('recommended shrinks small-sample ratings toward the prior', () => {
    // Scores: lis-001 8.7×40 → 8.57, ams-001 8.7×12 → 8.35, lis-002 9.4×3 → 8.21,
    // ams-002 7.9×20 → 7.82, lis-003 unrated → 7.50. Three 9.4s do not beat forty 8.7s.
    expect(ids(searchStays(smallCatalog, q(), ctx))).toEqual([
      'lis-001',
      'ams-001',
      'lis-002',
      'ams-002',
      'lis-003',
    ]);
  });

  it('rating-desc breaks the 8.7 tie by id and puts unrated last', () => {
    expect(ids(searchStays(smallCatalog, q({ sort: 'rating-desc' }), ctx))).toEqual([
      'lis-002',
      'ams-001',
      'lis-001',
      'ams-002',
      'lis-003',
    ]);
  });

  it('price-desc is the reverse order of totals', () => {
    const page = searchStays(smallCatalog, q({ ...dates, sort: 'price-desc' }), ctx);
    const totals = page.items.map((i) => i.offer!.price.totalCents);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
  });
});

describe('searchStays cursor pagination', () => {
  const sorts: SearchSort[] = ['recommended', 'rating-desc', 'price-asc', 'price-desc'];

  it.each(sorts)(
    '%s: pages of 2 concatenate to the unpaginated order with no gaps or duplicates',
    (sort) => {
      const query = q({ ...dates, sort });
      const full = ids(searchStays(smallCatalog, query, { ...ctx, pageSize: 100 }));
      const paged = collectAll(query, { ...ctx, pageSize: 2 });
      expect(paged).toEqual(full);
      expect(new Set(paged).size).toBe(paged.length);
    },
  );

  it('reports total and pageSize and ends with a null cursor', () => {
    const first = searchStays(smallCatalog, q(), { ...ctx, pageSize: 2 });
    expect(first).toMatchObject({ total: 5, pageSize: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toEqual(expect.any(String));
    const exact = searchStays(smallCatalog, q(), { ...ctx, pageSize: 5 });
    expect(exact.nextCursor).toBeNull();
  });

  it('stays stable when an earlier-seen item disappears between pages', () => {
    const query = q({ ...dates, guests: 3, sort: 'price-asc' });
    const first = searchStays(smallCatalog, query, { ...ctx, pageSize: 1 });
    const firstId = ids(first)[0]!;
    const full = ids(searchStays(smallCatalog, query, { ...ctx, pageSize: 100 }));
    // Book out the first result's rooms, then ask for page 2 with the old cursor.
    const rooms = smallCatalog.roomTypes.filter((r) => r.accommodationId === firstId);
    const overlay: ReservedStay[] = rooms.flatMap((room) =>
      ['2027-03-10', '2027-03-11'].flatMap((date) =>
        Array.from({ length: deriveNightlyInventory(SEED, room, date) }, () => ({
          roomTypeId: room.id,
          checkIn: '2027-03-10',
          checkOut: '2027-03-12',
          status: 'confirmed' as const,
        })),
      ),
    );
    const second = searchStays(
      smallCatalog,
      { ...query, cursor: first.nextCursor! },
      { ...ctx, pageSize: 1, reservations: overlay },
    );
    expect(ids(second)).toEqual([full[1]]);
  });

  it('rejects a cursor from a different search or a tampered cursor', () => {
    const first = searchStays(smallCatalog, q(), { ...ctx, pageSize: 2 });
    expect(
      errorCode(() =>
        searchStays(smallCatalog, q({ sort: 'rating-desc', cursor: first.nextCursor! }), ctx),
      ),
    ).toBe('VALIDATION_FAILED');
    expect(errorCode(() => searchStays(smallCatalog, q({ cursor: 'not-a-cursor!' }), ctx))).toBe(
      'VALIDATION_FAILED',
    );
    expect(errorCode(() => searchStays(smallCatalog, q({ cursor: 'eyJ2IjoyfQ' }), ctx))).toBe(
      'VALIDATION_FAILED',
    );
  });
});

describe('searchStays validation', () => {
  it.each<[string, Partial<SearchQuery>]>([
    ['past check-in', { checkIn: '2027-02-27', checkOut: '2027-03-02' }],
    ['31-night stay', { checkIn: '2027-03-10', checkOut: '2027-04-10' }],
    ['price sort without dates', { sort: 'price-asc' }],
    ['guests over the maximum', { guests: 7 }],
  ])('rejects %s with VALIDATION_FAILED', (_, overrides) => {
    expect(errorCode(() => searchStays(smallCatalog, q(overrides), ctx))).toBe('VALIDATION_FAILED');
  });
});
