import { describe, expect, it } from 'vitest';
import { BUCKET_COUNT, hashUtf8, murmur3x86_32, toBucket, utf8Bytes } from './hash.js';

// Reference: Python `mmh3.hash(text.encode('utf-8'), seed, signed=False)` (mmh3, the reference
// C implementation), printed by reference/reference_values.py.
const VECTORS: [string, number, number][] = [
  ['', 0, 0],
  ['', 1, 1_364_076_727],
  ['', 0xffffffff, 2_180_083_513],
  ['a', 0, 1_009_084_850],
  ['abc', 0, 3_017_643_002],
  ['abcd', 0, 1_139_631_978],
  ['Hello, world!', 0x9747b28c, 612_912_314],
  ['The quick brown fox jumps over the lazy dog', 0, 776_992_547],
  ['ü', 0, 2_017_519_274],
  ['日本語', 0, 2_779_017_879],
  ['🙂 ok', 0, 2_332_887_357],
];

describe('murmur3x86_32 over UTF-8', () => {
  it.each(VECTORS)('hash(%j, seed %i) = %i', (text, seed, expected) => {
    expect(hashUtf8(text, seed)).toBe(expected);
  });

  it('always returns an unsigned 32-bit integer', () => {
    for (let i = 0; i < 1000; i++) {
      const h = hashUtf8(`participant-${i}`);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
    }
  });

  it('covers every tail length (0–3 trailing bytes)', () => {
    const bytes = utf8Bytes('abcdefg');
    const lengths = [4, 5, 6, 7].map((n) => murmur3x86_32(bytes.subarray(0, n)));
    expect(new Set(lengths).size).toBe(4);
  });
});

describe('utf8Bytes', () => {
  const encoder = new TextEncoder();
  it.each([
    'plain ascii',
    'Zürich straße',
    '日本語のテキスト',
    'emoji 🙂 and 🏨',
    'lone high \ud83d surrogate',
    'lone low \ude42 surrogate',
    'trailing high \ud83d',
    '',
  ])('matches TextEncoder for %j', (text) => {
    expect([...utf8Bytes(text)]).toEqual([...encoder.encode(text)]);
  });
});

describe('toBucket', () => {
  it('maps to [0, 10 000)', () => {
    expect(BUCKET_COUNT).toBe(10_000);
    expect(toBucket(0)).toBe(0);
    expect(toBucket(9_999)).toBe(9_999);
    expect(toBucket(10_000)).toBe(0);
    expect(toBucket(0xffffffff)).toBe(7_295); // 4 294 967 295 mod 10 000
  });

  it('is close to uniform over many ids (chi-square over 100 bins)', () => {
    const bins = new Array<number>(100).fill(0);
    const n = 100_000;
    for (let i = 0; i < n; i++) bins[Math.floor(toBucket(hashUtf8(`id-${i}`)) / 100)]! += 1;
    const expected = n / 100;
    const chiSquare = bins.reduce(
      (sum, observed) => sum + (observed - expected) ** 2 / expected,
      0,
    );
    // 99 degrees of freedom: the 0.999 quantile is 148.2 (scipy.stats.chi2.ppf(0.999, 99)).
    expect(chiSquare).toBeLessThan(148.2);
  });
});
