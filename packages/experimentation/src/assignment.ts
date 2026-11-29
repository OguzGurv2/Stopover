import type { ExperimentAssignment, ExperimentDefinition, Variant } from '@stopover/contracts';
import { BUCKET_COUNT, murmur3x86_32, toBucket, utf8Bytes } from './hash.js';

/**
 * Deterministic assignment (ADR 0002).
 *
 * Every participant gets two buckets in [0, 10 000) from the UTF-8 string
 * `${salt}:${experimentKey}:${participantId}`:
 *
 * - the **allocation bucket** (MurmurHash3 seed 0) decides enrolment:
 *   enrolled ⇔ bucket < trafficAllocationBps. 0 bps enrols nobody, 10 000 enrols everyone,
 *   1 bps enrols exactly bucket 0.
 * - the **variant bucket** (same string, seed `VARIANT_HASH_SEED`, so an independent value)
 *   picks the variant: variants are laid out in definition order on [0, 10 000) with widths
 *   equal to their weights; variant i owns [c(i−1), c(i)) where c is the running sum of
 *   weights. A variant with weight 0 receives nobody.
 *
 * What this guarantees:
 * 1. Same inputs, same answer, on every engine and in every session. No state is stored.
 * 2. Raising the allocation only adds participants (those with bucket in [old, new)); lowering
 *    it only removes participants (bucket in [new, old)). Nobody who stays enrolled changes
 *    variant, because the variant bucket does not depend on the allocation.
 * 3. Changing weights moves only participants whose variant bucket lies between an old and a
 *    new boundary. For two variants that is |Δweight| of traffic, the minimum possible. With
 *    three or more variants a change can move more than the minimum, because boundaries are
 *    contiguous; this project only runs two-variant tests.
 * 4. Changing the salt or the experiment key reshuffles everyone. Never do either while
 *    running.
 *
 * Allocation and variant must be independent, or the enrolled subset would be skewed towards
 * one variant. Using two seeds of the same hash is the standard way to get that; the tests
 * check the joint distribution empirically.
 */
export const ALLOCATION_HASH_SEED = 0;
export const VARIANT_HASH_SEED = 0x9e3779b9;

export function assignmentKey(salt: string, experimentKey: string, participantId: string): string {
  return `${salt}:${experimentKey}:${participantId}`;
}

export interface Buckets {
  allocation: number;
  variant: number;
}

export function bucketsFor(
  experiment: Pick<ExperimentDefinition, 'salt' | 'key'>,
  participantId: string,
): Buckets {
  const bytes = utf8Bytes(assignmentKey(experiment.salt, experiment.key, participantId));
  return {
    allocation: toBucket(murmur3x86_32(bytes, ALLOCATION_HASH_SEED)),
    variant: toBucket(murmur3x86_32(bytes, VARIANT_HASH_SEED)),
  };
}

/** The variant owning `variantBucket`, given weights that sum to 10 000. */
export function variantForBucket(variants: readonly Variant[], variantBucket: number): Variant {
  if (!Number.isInteger(variantBucket) || variantBucket < 0 || variantBucket >= BUCKET_COUNT) {
    throw new RangeError(`Variant bucket must be an integer in [0, ${BUCKET_COUNT})`);
  }
  let upper = 0;
  for (const variant of variants) {
    upper += variant.weightBps;
    if (variantBucket < upper) return variant;
  }
  throw new RangeError('Variant weights must sum to 10 000 bps');
}

export function isEnrolled(allocationBucket: number, trafficAllocationBps: number): boolean {
  return allocationBucket < trafficAllocationBps;
}

/**
 * Assigns one participant. Only a running experiment enrols anyone; a draft or stopped one
 * reports `not-running` and the caller serves the default.
 */
export function assign(
  experiment: Pick<
    ExperimentDefinition,
    'key' | 'salt' | 'status' | 'trafficAllocationBps' | 'variants'
  >,
  participantId: string,
): ExperimentAssignment {
  if (experiment.status !== 'running') {
    return {
      enrolled: false,
      experimentKey: experiment.key,
      reason: 'not-running',
      bucket: null,
    };
  }
  const buckets = bucketsFor(experiment, participantId);
  if (!isEnrolled(buckets.allocation, experiment.trafficAllocationBps)) {
    return {
      enrolled: false,
      experimentKey: experiment.key,
      reason: 'outside-traffic-allocation',
      bucket: buckets.allocation,
    };
  }
  return {
    enrolled: true,
    experimentKey: experiment.key,
    variantKey: variantForBucket(experiment.variants, buckets.variant).key,
    bucket: buckets.allocation,
    variantBucket: buckets.variant,
  };
}
