import { z } from 'zod';
import { dateTimeSchema } from './primitives.js';

export const healthResponseSchema = z.strictObject({
  status: z.literal('ok'),
  service: z.string(),
  uptimeSeconds: z.number().min(0),
  checkedAt: dateTimeSchema,
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
