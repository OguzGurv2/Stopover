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
export { EXPERIMENTS, SEARCH_CARD_EXPERIMENT } from './config.js';
export { transitionExperiment } from './lifecycle.js';
export {
  FEATURE_FLAGS,
  SEARCH_CARD_VALUES,
  type FlagKey,
  type FlagValue,
  type SearchCardValue,
  type TypedFlag,
} from './flag-config.js';
export { evaluateFlag, validateFlags, type FlagDecision, type FlagReason } from './flags.js';
export { exposureEventId, hashedUuid } from './exposure.js';
export { formatCount, formatPercent, formatPoints, formatPValue } from './format.js';

export * from './stats/estimate.js';
export { normalCdf, normalQuantile, normalSurvival, twoSidedPValue } from './stats/normal.js';
export { chiSquareSurvival, logGamma, regularizedGammaQ } from './stats/chi-square.js';
export {
  criticalValue,
  MIN_EXPECTED_COUNT,
  newcombeDifferenceInterval,
  rate,
  relativeUplift,
  relativeUpliftInterval,
  twoProportionZTest,
  wilsonInterval,
  zTestValidity,
  type Arm,
  type ValidityIssue,
  type ZTestResult,
} from './stats/proportions.js';
export {
  achievedPower,
  controlSampleSizeExact,
  requiredSampleSize,
  type SampleSize,
  type SampleSizeInput,
} from './stats/power.js';
export {
  sampleRatioMismatch,
  SRM_MIN_EXPECTED,
  SRM_P_VALUE_THRESHOLD,
  type SrmArm,
  type SrmInputArm,
  type SrmResult,
} from './stats/srm.js';

export {
  accountedFor,
  prepareExperimentData,
  type EventAccounting,
  type ParticipantOutcome,
  type PreparedExperimentData,
} from './analysis/participants.js';
export { countMetric, METRICS, type Counts, type MetricDefinition } from './analysis/metrics.js';
export {
  analyseExperiment,
  plannedSampleSizes,
  type ExperimentAnalysis,
  type Funnel,
  type GuardrailAssessment,
  type GuardrailStatus,
  type MetricComparison,
  type MetricRole,
  type PlanStatus,
  type ProportionSummary,
  type Readiness,
  type VariantSummary,
} from './analysis/analyse.js';
export {
  cumulativeLooks,
  peekingFalsePositiveRate,
  type CumulativeView,
  type Look,
  type PeekingSimulationInput,
  type PeekingSimulationResult,
} from './peeking.js';
export {
  impliedConversion,
  simulate,
  simulatedDefinition,
  type SimulationConfig,
  type SimulationResult,
  type StepProbabilities,
} from './simulator.js';
