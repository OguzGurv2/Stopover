/**
 * @stopover/experimentation: deterministic assignment, feature flags, exposure ids, event
 * analysis, statistics and a seeded simulator. Framework-free; identical in browsers and Node.
 */
export { BUCKET_COUNT, hashUtf8, murmur3x86_32, toBucket, utf8Bytes } from './hash.js';
export {
  ALLOCATION_HASH_SEED,
  assign,
  assignmentKey,
  bucketsFor,
  isEnrolled,
  VARIANT_HASH_SEED,
  variantForBucket,
  type Buckets,
} from './assignment.js';
export {
  EXPERIMENTS,
  FEATURE_FLAGS,
  SEARCH_CARD_EXPERIMENT,
  SEARCH_CARD_VALUES,
  type FlagKey,
  type FlagValue,
  type SearchCardValue,
  type TypedFlag,
} from './config.js';
export { evaluateFlag, validateFlags, type FlagDecision, type FlagReason } from './flags.js';
export { exposureEventId, hashedUuid } from './exposure.js';
