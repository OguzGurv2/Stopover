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

/** Conversion events an experiment may use as its primary metric. */
export const experimentMetricSchema = z.enum(['stay_viewed', 'reservation_created']);
export type ExperimentMetric = z.infer<typeof experimentMetricSchema>;

export const experimentDefinitionSchema = z
  .strictObject({
    key: slugIdSchema,
    name: z.string().min(1),
    hypothesis: z.string().min(1),
    status: experimentStatusSchema,
    /** Share of all participants enrolled at all (10 000 = everyone). */
    trafficAllocationBps: basisPointsSchema,
    variants: z.array(variantSchema).min(2).max(5),
    primaryMetric: experimentMetricSchema,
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
    /** Hash bucket in [0, 10 000) the assignment was derived from. */
    bucket: z.int().min(0).max(9_999),
  }),
  z.strictObject({
    enrolled: z.literal(false),
    experimentKey: slugIdSchema,
    reason: z.enum(['not-running', 'outside-traffic-allocation']),
  }),
]);
export type ExperimentAssignment = z.infer<typeof experimentAssignmentSchema>;

export const featureFlagSchema = z.strictObject({
  key: slugIdSchema,
  description: z.string(),
  /** Kill switch: when false the flag is off for everyone regardless of rollout. */
  enabled: z.boolean(),
  /** Share of participants (by stable hash) that see the flag on. */
  rolloutBps: basisPointsSchema,
});
export type FeatureFlag = z.infer<typeof featureFlagSchema>;
