import type { ExperimentDefinition, Variant } from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { assign, bucketsFor, variantForBucket } from './assignment.js';
import { SEARCH_CARD_EXPERIMENT } from './config.js';
import { hashedUuid } from './exposure.js';

const PARTICIPANT = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

function experiment(overrides: Partial<ExperimentDefinition> = {}): ExperimentDefinition {
  return { ...SEARCH_CARD_EXPERIMENT, status: 'running', ...overrides };
}

function withWeights(a: number, b: number): Variant[] {
  const [control, treatment] = SEARCH_CARD_EXPERIMENT.variants;
  return [
    { ...control!, weightBps: a },
    { ...treatment!, weightBps: b },
  ];
}

const ids = Array.from({ length: 20_000 }, (_, i) => hashedUuid(`assignment-test-${i}`));

describe('bucketsFor', () => {
  it('matches the reference hash of "salt:key:participant" (stable forever)', () => {
    // mmh3.hash('search-card-design-v1:search-card-design:0a1b…2c3d', seed) from
    // reference/reference_values.py: 1 500 591 400 (seed 0) and 1 852 295 951 (seed 0x9e3779b9).
    expect(bucketsFor(SEARCH_CARD_EXPERIMENT, PARTICIPANT)).toEqual({
      allocation: 1_400,
      variant: 5_951,
    });
  });

  it('gives the same buckets for the same inputs and different ones per salt', () => {
    expect(bucketsFor(SEARCH_CARD_EXPERIMENT, PARTICIPANT)).toEqual(
      bucketsFor(SEARCH_CARD_EXPERIMENT, PARTICIPANT),
    );
    const resalted = ids.filter(
      (id) =>
        bucketsFor(SEARCH_CARD_EXPERIMENT, id).variant !==
        bucketsFor({ ...SEARCH_CARD_EXPERIMENT, salt: 'search-card-design-v2' }, id).variant,
    );
    expect(resalted.length).toBeGreaterThan(ids.length * 0.99);
  });

  it('keeps the allocation and variant buckets independent', () => {
    // 2×2 table: inside a 30 % allocation or not, variant bucket below 5 000 or not.
    const table = [
      [0, 0],
      [0, 0],
    ];
    for (const id of ids) {
      const b = bucketsFor(SEARCH_CARD_EXPERIMENT, id);
      table[b.allocation < 3_000 ? 0 : 1]![b.variant < 5_000 ? 0 : 1]! += 1;
    }
    const n = ids.length;
    let chiSquare = 0;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 2; c++) {
        const row = table[r]![0]! + table[r]![1]!;
        const col = table[0]![c]! + table[1]![c]!;
        const expected = (row * col) / n;
        chiSquare += (table[r]![c]! - expected) ** 2 / expected;
      }
    }
    // 1 degree of freedom: 10.83 is the 0.999 quantile.
    expect(chiSquare).toBeLessThan(10.83);
  });
});

describe('variantForBucket boundaries', () => {
  const variants = withWeights(5_000, 5_000);
  it('assigns [0, 5 000) to the first variant and [5 000, 10 000) to the second', () => {
    expect(variantForBucket(variants, 0).key).toBe('standard');
    expect(variantForBucket(variants, 4_999).key).toBe('standard');
    expect(variantForBucket(variants, 5_000).key).toBe('total-first');
    expect(variantForBucket(variants, 9_999).key).toBe('total-first');
  });

  it('never assigns a variant with weight 0', () => {
    const all = withWeights(10_000, 0);
    expect(variantForBucket(all, 9_999).key).toBe('standard');
    const none = withWeights(0, 10_000);
    expect(variantForBucket(none, 0).key).toBe('total-first');
  });

  it('rejects buckets outside [0, 10 000) and weights that do not cover it', () => {
    expect(() => variantForBucket(variants, -1)).toThrow(RangeError);
    expect(() => variantForBucket(variants, 10_000)).toThrow(RangeError);
    expect(() => variantForBucket(variants, 1.5)).toThrow(RangeError);
    expect(() => variantForBucket(withWeights(5_000, 4_000), 9_500)).toThrow(RangeError);
  });
});

describe('assign', () => {
  it('assigns the reference participant to B (variant bucket 5 951 ≥ 5 000)', () => {
    expect(assign(experiment(), PARTICIPANT)).toEqual({
      enrolled: true,
      experimentKey: 'search-card-design',
      variantKey: 'total-first',
      bucket: 1_400,
      variantBucket: 5_951,
    });
  });

  it('enrols nobody unless the experiment is running', () => {
    for (const status of ['draft', 'stopped'] as const) {
      expect(assign(experiment({ status }), PARTICIPANT)).toEqual({
        enrolled: false,
        experimentKey: 'search-card-design',
        reason: 'not-running',
        bucket: null,
      });
    }
  });

  it('applies allocation boundaries exactly: enrolled ⇔ bucket < allocation', () => {
    // The reference participant's allocation bucket is 1 400.
    expect(assign(experiment({ trafficAllocationBps: 1_400 }), PARTICIPANT).enrolled).toBe(false);
    expect(assign(experiment({ trafficAllocationBps: 1_401 }), PARTICIPANT).enrolled).toBe(true);
    expect(assign(experiment({ trafficAllocationBps: 0 }), PARTICIPANT)).toMatchObject({
      enrolled: false,
      reason: 'outside-traffic-allocation',
      bucket: 1_400,
    });
    const everyone = ids.every((id) => assign(experiment(), id).enrolled);
    expect(everyone).toBe(true);
    const nobody = ids.some((id) => assign(experiment({ trafficAllocationBps: 0 }), id).enrolled);
    expect(nobody).toBe(false);
  });

  it('splits close to the weights', () => {
    const b = ids.filter((id) => {
      const a = assign(experiment(), id);
      return a.enrolled && a.variantKey === 'total-first';
    }).length;
    // 20 000 draws at 50 %: 4 standard deviations is ±283.
    expect(Math.abs(b - 10_000)).toBeLessThan(283);
  });

  it('raising the allocation only adds participants and never moves anyone between variants', () => {
    const at = (bps: number) =>
      new Map(
        ids.map((id) => {
          const a = assign(experiment({ trafficAllocationBps: bps }), id);
          return [id, a.enrolled ? a.variantKey : null] as const;
        }),
      );
    const small = at(1_000);
    const large = at(6_000);
    let added = 0;
    for (const id of ids) {
      const before = small.get(id);
      const after = large.get(id);
      if (before !== null) expect(after).toBe(before);
      else if (after !== null) added++;
    }
    expect(added).toBeGreaterThan(9_000);
  });

  it('changing weights moves only participants between the old and new boundary', () => {
    for (const id of ids) {
      const { variant } = bucketsFor(SEARCH_CARD_EXPERIMENT, id);
      const before = assign(experiment({ variants: withWeights(5_000, 5_000) }), id);
      const after = assign(experiment({ variants: withWeights(6_000, 4_000) }), id);
      if (!before.enrolled || !after.enrolled) throw new Error('everyone is enrolled at 100 %');
      const moved = before.variantKey !== after.variantKey;
      expect(moved).toBe(variant >= 5_000 && variant < 6_000);
    }
  });
});
