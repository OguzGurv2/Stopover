import { Controller, Get } from '@nestjs/common';
import { API_ROUTES, BRAND, healthResponseSchema, type HealthResponse } from '@stopover/contracts';

@Controller()
export class HealthController {
  @Get(API_ROUTES.health.path)
  getHealth(): HealthResponse {
    return healthResponseSchema.parse({
      status: 'ok',
      service: `${BRAND.slug}-api`,
      uptimeSeconds: Math.round(process.uptime()),
      checkedAt: new Date().toISOString(),
    });
  }
}
