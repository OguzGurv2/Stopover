import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catalogSchema, DEFAULT_SEARCH_QUERY } from '@stopover/contracts';
import { searchStays } from '@stopover/domain';
import { generateCatalog, PROPERTIES_PER_CITY, serializeCatalog } from './generator.js';
import { catalog, INVENTORY_SEED } from './index.js';

const rebuilt = generateCatalog();

describe('fixture generation', () => {
  it('regenerates the committed files byte for byte', () => {
    for (const [file, contents] of Object.entries(serializeCatalog(rebuilt))) {
      const committed = readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8');
      expect(contents === committed, `${file} differs; run pnpm fixtures:generate`).toBe(true);
    }
  });

  it('is deterministic within a process and seed-dependent', () => {
    expect(generateCatalog()).toStrictEqual(rebuilt);
    expect(generateCatalog('another-seed').accommodations[0]).not.toStrictEqual(
      rebuilt.accommodations[0],
    );
  });

  it('exports exactly the committed data, and it satisfies the contract schema', () => {
    expect(catalog).toStrictEqual(rebuilt);
    expect(() => catalogSchema.parse(catalog)).not.toThrow();
  });
});

describe('catalog integrity', () => {
  const { destinations, accommodations, roomTypes, reviews } = catalog;

  it(`has 8 destinations with ${PROPERTIES_PER_CITY} properties each and unique ids and names`, () => {
    expect(destinations).toHaveLength(8);
    for (const d of destinations) {
      expect(accommodations.filter((a) => a.destinationId === d.id)).toHaveLength(
        PROPERTIES_PER_CITY,
      );
    }
    for (const list of [destinations, accommodations, roomTypes, reviews]) {
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    }
    expect(new Set(accommodations.map((a) => a.name)).size).toBe(accommodations.length);
  });

  it('gives every property 2–4 room types and only references existing parents', () => {
    const ids = new Set(accommodations.map((a) => a.id));
    for (const a of accommodations) {
      const rooms = roomTypes.filter((r) => r.accommodationId === a.id);
      expect(rooms.length).toBeGreaterThanOrEqual(2);
      expect(rooms.length).toBeLessThanOrEqual(4);
    }
    expect(roomTypes.every((r) => ids.has(r.accommodationId))).toBe(true);
    expect(reviews.every((r) => ids.has(r.accommodationId))).toBe(true);
  });

  it('stores rating averages and counts that match the reviews exactly', () => {
    for (const a of accommodations) {
      const own = reviews.filter((r) => r.accommodationId === a.id);
      expect(a.reviewCount).toBe(own.length);
      const expected =
        own.length === 0
          ? null
          : Math.round((own.reduce((s, r) => s + r.rating, 0) / own.length) * 10) / 10;
      expect(a.ratingAverage).toBe(expected);
    }
  });

  it('only claims "family rooms" when a room actually sleeps four or more', () => {
    for (const a of accommodations) {
      const fits4 = roomTypes.some((r) => r.accommodationId === a.id && r.maxGuests >= 4);
      expect(a.amenities.includes('family-rooms')).toBe(fits4);
    }
  });

  it('uses first names only for reviewers and dates reviews before the anchor date', () => {
    expect(reviews.every((r) => /^[A-Z][a-z]+$/.test(r.reviewerFirstName))).toBe(true);
    expect(
      reviews.every((r) => r.publishedOn <= '2026-11-01' && r.publishedOn.slice(0, 7) > r.stayedIn),
    ).toBe(true);
  });

  it('has plausible distributions', () => {
    const freeShare =
      accommodations.filter((a) => a.cancellationPolicy.type === 'free-cancellation').length /
      accommodations.length;
    expect(freeShare).toBeGreaterThan(0.4);
    expect(freeShare).toBeLessThan(0.8);
    const meanRating = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
    expect(meanRating).toBeGreaterThan(7);
    expect(meanRating).toBeLessThan(9);
    expect(reviews.some((r) => r.rating <= 4)).toBe(true);
    expect(accommodations.some((a) => a.reviewCount === 0)).toBe(true);
    for (const type of ['hotel', 'apartment', 'guesthouse', 'hostel'] as const) {
      expect(accommodations.some((a) => a.propertyType === type)).toBe(true);
    }
  });
});

describe('derived availability over the real catalog', () => {
  const context = { seed: INVENTORY_SEED, today: '2027-01-10', pageSize: 200 };
  const shareAvailable = (checkIn: string, checkOut: string) =>
    searchStays(catalog, { ...DEFAULT_SEARCH_QUERY, checkIn, checkOut }, context).total /
    catalog.accommodations.length;

  it('leaves most stays bookable off-season and fewer in a summer weekend, but never none', () => {
    const winter = shareAvailable('2027-02-02', '2027-02-05'); // Tue–Fri in February
    const summer = shareAvailable('2027-06-25', '2027-06-28'); // Fri–Mon in late June
    expect(winter).toBeGreaterThan(0.85);
    expect(summer).toBeGreaterThan(0.4);
    expect(summer).toBeLessThan(winter);
  });
});
