import { z } from 'zod';
import { basisPointsSchema, dateTimeSchema, slugIdSchema } from './primitives.js';

export const EXPERIMENT_STATUSES = ['draft', 'running', 'stopped'] as const;
export const experimentStatusSchema = z.enum(EXPERIMENT_STATUSES);
export type ExperimentStatus = z.infer<typeof experimentStatusSchema>;

export const variantSchema = z.strictObject({
  key: slugIdSchema,
  name: z.string().min(1),
  description: z.string(),
  /** Share of enrolled participants; all variants of an experiment sum to 10 000. */
  weightBps: basisPointsSchema,
  isControl: z.boolean(),
});
export type Variant = z.infer<typeof variantSchema>;

/**
 * Participant-level metrics the analysis computes (definitions in `@stopover/experimentation`).
 * Each is a proportion: participants who did something after their first exposure, divided by
 * the participants who could have.
 * - `reservation-conversion`: reserved at least once / exposed participants
 * - `stay-view-clickthrough`: opened at least one stay / exposed participants
 * - `cancellation-rate`: cancelled a reservation made after exposure / participants who reserved
 */
export const EXPERIMENT_METRICS = [
  'reservation-conversion',
  'stay-view-clickthrough',
  'cancellation-rate',
] as const;
export const experimentMetricSchema = z.enum(EXPERIMENT_METRICS);
export type ExperimentMetric = z.infer<typeof experimentMetricSchema>;

export const experimentMetricsSchema = z.strictObject({
  /** The one metric the decision is made on; the sample size is planned for it. */
  primary: experimentMetricSchema,
  /** Reported for understanding, not for the decision. */
  secondary: z.array(experimentMetricSchema),
  /** Metrics that must not get worse. `maxIncrease` is the largest absolute rise accepted. */
  guardrails: z.array(
    z.strictObject({ metric: experimentMetricSchema, maxIncrease: z.number().gt(0).lt(1) }),
  ),
});
export type ExperimentMetrics = z.infer<typeof experimentMetricsSchema>;

/**
 * Fixed-horizon plan, decided before the experiment starts. The analysis is decision-ready only
 * once every variant has `sampleSizePerVariant` participants.
 */
export const experimentPlanSchema = z.strictObject({
  /** Expected control rate of the primary metric. */
  baselineRate: z.number().gt(0).lt(1),
  /** Smallest absolute difference in the primary metric the test should reliably detect. */
  minimumDetectableEffect: z.number().gt(0).lt(1),
  /** Two-sided significance level. */
  alpha: z.number().gt(0).lt(1),
  /** Probability of detecting a true difference of exactly the MDE. */
  power: z.number().gt(0).lt(1),
  /** Planned participants per variant, computed from the four values above. */
  sampleSizePerVariant: z.int().min(1),
});
export type ExperimentPlan = z.infer<typeof experimentPlanSchema>;

export const experimentDefinitionSchema = z
  .strictObject({
    key: slugIdSchema,
    name: z.string().min(1),
    hypothesis: z.string().min(1),
    status: experimentStatusSchema,
    /** Share of all participants enrolled at all (10 000 = everyone). */
    trafficAllocationBps: basisPointsSchema,
    variants: z.array(variantSchema).min(2).max(5),
    metrics: experimentMetricsSchema,
    plan: experimentPlanSchema,
    /** Hash salt. Changing it reshuffles every assignment, so it is fixed once running. */
    salt: z.string().min(1).max(64),
    startedAt: dateTimeSchema.nullable(),
    stoppedAt: dateTimeSchema.nullable(),
  })
  .superRefine((experiment, ctx) => {
    const total = experiment.variants.reduce((sum, v) => sum + v.weightBps, 0);
    if (total !== 10_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['variants'],
        message: 'Variant weights must sum to 10 000 bps',
      });
    }
    if (experiment.variants.filter((v) => v.isControl).length !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['variants'],
        message: 'Exactly one variant must be the control',
      });
    }
    if (new Set(experiment.variants.map((v) => v.key)).size !== experiment.variants.length) {
      ctx.addIssue({ code: 'custom', path: ['variants'], message: 'Variant keys must be unique' });
    }
    if (experiment.plan.baselineRate + experiment.plan.minimumDetectableEffect >= 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['plan'],
        message: 'Baseline plus minimum detectable effect must stay below 100 %',
      });
    }
  });
export type ExperimentDefinition = z.infer<typeof experimentDefinitionSchema>;

export const experimentStatusInfoSchema = z.strictObject({
  key: slugIdSchema,
  status: experimentStatusSchema,
  startedAt: dateTimeSchema.nullable(),
  stoppedAt: dateTimeSchema.nullable(),
});
export type ExperimentStatusInfo = z.infer<typeof experimentStatusInfoSchema>;

export const setExperimentStatusInputSchema = z.strictObject({
  key: slugIdSchema,
  status: experimentStatusSchema,
});
export type SetExperimentStatusInput = z.infer<typeof setExperimentStatusInputSchema>;

/** The outcome of assigning one participant to one experiment. */
export const experimentAssignmentSchema = z.discriminatedUnion('enrolled', [
  z.strictObject({
    enrolled: z.literal(true),
    experimentKey: slugIdSchema,
    variantKey: slugIdSchema,
    /** Allocation hash bucket in [0, 10 000): enrolled because it is below the allocation. */
    bucket: z.int().min(0).max(9_999),
    /** Independent variant hash bucket in [0, 10 000), mapped through the variant weights. */
    variantBucket: z.int().min(0).max(9_999),
  }),
  z.strictObject({
    enrolled: z.literal(false),
    experimentKey: slugIdSchema,
    reason: z.enum(['not-running', 'outside-traffic-allocation']),
    /** Allocation bucket, when the participant was hashed at all. */
    bucket: z.int().min(0).max(9_999).nullable(),
  }),
]);
export type ExperimentAssignment = z.infer<typeof experimentAssignmentSchema>;

/**
 * A feature flag decides which value of a UI choice a participant gets. Flags live in one static
 * config (`@stopover/experimentation`) that both modes read. A flag backed by an experiment
 * serves each variant's mapped value while the experiment runs; otherwise everyone gets the
 * default.
 */
export const featureFlagSchema = z
  .strictObject({
    key: slugIdSchema,
    description: z.string(),
    /** Every value the flag can take. */
    values: z.array(slugIdSchema).min(1),
    /** Served when no running experiment decides: draft, stopped, outside the allocation. */
    defaultValue: slugIdSchema,
    experiment: z
      .strictObject({
        key: slugIdSchema,
        /** Variant key → flag value. Every variant must be mapped. */
        values: z.record(slugIdSchema, slugIdSchema),
      })
      .nullable(),
  })
  .superRefine((flag, ctx) => {
    if (!flag.values.includes(flag.defaultValue)) {
      ctx.addIssue({ code: 'custom', path: ['defaultValue'], message: 'Default is not a value' });
    }
    for (const value of Object.values(flag.experiment?.values ?? {})) {
      if (!flag.values.includes(value)) {
        ctx.addIssue({
          code: 'custom',
          path: ['experiment', 'values'],
          message: `"${value}" is not a value of this flag`,
        });
      }
    }
  });
export type FeatureFlag = z.infer<typeof featureFlagSchema>;
