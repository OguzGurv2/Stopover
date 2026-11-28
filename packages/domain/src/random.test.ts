import { describe, expect, it } from 'vitest';
import { createRng, hashString, hashToUnit, mulberry32 } from './random.js';

describe('hashString', () => {
  it('is stable across runs and platforms (golden values)', () => {
    // If these change, every derived price, inventory figure and assignment changes too.
    expect(hashString('')).toBe(hashString(''));
    expect([hashString(''), hashString('a'), hashString('stopover')]).toMatchInlineSnapshot(`
      [
        2872998923,
        444641715,
        2466070327,
      ]
    `);
  });

  it('returns unsigned 32-bit integers and distinguishes near-identical inputs', () => {
    for (const input of ['a', 'b', 'ab', 'ba', 'x'.repeat(1000), 'Príncipe']) {
      const h = hashString(input);
      expect(Number.isInteger(h) && h >= 0 && h < 2 ** 32).toBe(true);
    }
    expect(hashString('room-1:2027-03-01')).not.toBe(hashString('room-1:2027-03-02'));
  });

  it('spreads sequential keys evenly across 10 buckets', () => {
    const buckets = new Array<number>(10).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) buckets[Math.floor(hashToUnit(`participant-${i}`) * 10)]! += 1;
    // Chi-square with 9 degrees of freedom; 27.88 is the 0.1 % critical value.
    const expected = n / 10;
    const chiSquare = buckets.reduce(
      (sum, observed) => sum + (observed - expected) ** 2 / expected,
      0,
    );
    expect(chiSquare).toBeLessThan(27.88);
  });
});

describe('mulberry32 / createRng', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(seqA).toMatchInlineSnapshot(`
      [
        0.011704753153026104,
        0.06195825757458806,
        0.97690763277933,
        0.6990287057124078,
        0.5214452685322613,
      ]
    `);
    expect(Array.from({ length: 5 }, mulberry32(8))).not.toEqual(seqA);
  });

  it('matches the reference mulberry32 for seeds beyond 2^31', () => {
    const next = mulberry32(4_000_000_000);
    expect([next(), next()]).toEqual([0.6919068221468478, 0.5511944761965424]);
  });

  it('accepts string seeds', () => {
    expect(createRng('catalog').next()).toBe(createRng('catalog').next());
  });

  it('int() is inclusive at both ends and stays in range', () => {
    const rng = createRng(1);
    const seen = new Set<number>();
    for (let i = 0; i < 2_000; i++) {
      const v = rng.int(3, 6);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
    expect(() => rng.int(5, 4)).toThrow(RangeError);
  });

  it('shuffle and sample return permutations without mutating input', () => {
    const rng = createRng(3);
    const input = [1, 2, 3, 4, 5, 6];
    const shuffled = rng.shuffle(input);
    expect([...shuffled].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    const sample = rng.sample(input, 3);
    expect(new Set(sample).size).toBe(3);
    expect(() => rng.pick([])).toThrow(RangeError);
  });

  it('normal() has roughly the requested mean and spread', () => {
    const rng = createRng(11);
    const values = Array.from({ length: 20_000 }, () => rng.normal(8, 1.5));
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);
    expect(mean).toBeCloseTo(8, 1);
    expect(sd).toBeCloseTo(1.5, 1);
  });
});
