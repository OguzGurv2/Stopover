import { describe, expect, it } from 'vitest';
import { addDays, dayOfWeek, enumerateNights, monthOf } from './dates.js';
import { deriveNightlyInventory, deriveNightlyRate, deriveNightlyRates } from './inventory.js';

const room = { id: 'lis-001-r1', baseRateCents: 12_000, baseInventory: 5 };
const singleUnit = { id: 'lis-002-r1', baseRateCents: 15_000, baseInventory: 1 };
const year = enumerateNights('2027-01-01', '2028-01-01');
const mean = (values: number[]) => values.reduce((s, v) => s + v, 0) / values.length;

describe('deriveNightlyRate', () => {
  it('is deterministic and pinned (fixtures and the API seed depend on it)', () => {
    expect(deriveNightlyRate(42, room, '2027-07-16')).toBe(
      deriveNightlyRate(42, room, '2027-07-16'),
    );
    expect([
      deriveNightlyRate(42, room, '2027-01-12'),
      deriveNightlyRate(42, room, '2027-07-16'),
      deriveNightlyRate(7, room, '2027-07-16'),
    ]).toMatchInlineSnapshot(`
      [
        9100,
        16400,
        17100,
      ]
    `);
  });

  it('returns whole euros within plausible bounds of the base rate', () => {
    for (const date of year) {
      const rate = deriveNightlyRate(42, room, date);
      expect(rate % 100).toBe(0);
      expect(rate).toBeGreaterThanOrEqual(room.baseRateCents * 0.85 * 0.92 * 0.94 - 100);
      expect(rate).toBeLessThanOrEqual(room.baseRateCents * 1.25 * 1.18 * 1.06 + 100);
    }
  });

  it('charges more on Friday/Saturday nights and in summer', () => {
    const weekend = year
      .filter((d) => dayOfWeek(d) >= 5)
      .map((d) => deriveNightlyRate(42, room, d));
    const midweek = year
      .filter((d) => dayOfWeek(d) >= 1 && dayOfWeek(d) <= 3)
      .map((d) => deriveNightlyRate(42, room, d));
    expect(mean(weekend)).toBeGreaterThan(mean(midweek) * 1.15);
    const july = year.filter((d) => monthOf(d) === 7).map((d) => deriveNightlyRate(42, room, d));
    const january = year.filter((d) => monthOf(d) === 1).map((d) => deriveNightlyRate(42, room, d));
    expect(mean(july)).toBeGreaterThan(mean(january) * 1.3);
  });

  it('lists one rate per night of the stay', () => {
    const rates = deriveNightlyRates(42, room, '2027-03-12', '2027-03-15');
    expect(rates.map((r) => r.date)).toEqual(['2027-03-12', '2027-03-13', '2027-03-14']);
    expect(rates[1]!.rateCents).toBe(deriveNightlyRate(42, room, '2027-03-13'));
  });
});

describe('deriveNightlyInventory', () => {
  it('is deterministic and never outside [0, baseInventory]', () => {
    for (const date of year) {
      const units = deriveNightlyInventory(42, room, date);
      expect(units).toBe(deriveNightlyInventory(42, room, date));
      expect(Number.isInteger(units) && units >= 0 && units <= room.baseInventory).toBe(true);
    }
  });

  it('depends on the seed', () => {
    const a = year.map((d) => deriveNightlyInventory(1, room, d));
    const b = year.map((d) => deriveNightlyInventory(2, room, d));
    expect(a).not.toEqual(b);
  });

  it('sells out some nights but leaves most nights bookable', () => {
    const soldOut =
      year.filter((d) => deriveNightlyInventory(42, singleUnit, d) === 0).length / year.length;
    expect(soldOut).toBeGreaterThan(0.02);
    expect(soldOut).toBeLessThan(0.4);
  });

  it('is busier at weekends and in summer', () => {
    const free = (dates: string[]) => mean(dates.map((d) => deriveNightlyInventory(42, room, d)));
    expect(free(year.filter((d) => dayOfWeek(d) >= 5))).toBeLessThan(
      free(year.filter((d) => dayOfWeek(d) <= 3)),
    );
    expect(free(year.filter((d) => monthOf(d) === 8))).toBeLessThan(
      free(year.filter((d) => monthOf(d) === 2)),
    );
  });

  it('works for any date, not just a materialised window', () => {
    expect(deriveNightlyInventory(42, room, addDays('2027-01-01', 5_000))).toBeGreaterThanOrEqual(
      0,
    );
  });
});
