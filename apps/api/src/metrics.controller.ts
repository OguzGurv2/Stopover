import { Controller, Get, Inject, Query } from '@nestjs/common';
import { API_ROUTES, reliabilitySnapshotQuerySchema } from '@stopover/contracts';
import { z } from 'zod';
import { ApiTelemetry, parse } from './http.js';

const numberParam = z.string().regex(/^\d+$/).transform(Number);
const snapshotParams = z
  .strictObject({ source: z.string(), from: numberParam, to: numberParam, bucketMs: numberParam })
  .pipe(reliabilitySnapshotQuerySchema);

@Controller()
export class MetricsController {
  constructor(@Inject(ApiTelemetry) private readonly telemetry: ApiTelemetry) {}

  @Get(API_ROUTES.reliabilitySnapshot.path)
  snapshot(@Query() params: unknown) {
    return this.telemetry.snapshot(parse(snapshotParams, params));
  }
}
