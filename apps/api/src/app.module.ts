import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module.js';
import { ExperimentsController } from './experiments.controller.js';
import { HealthController } from './health/health.controller.js';
import { ApiTelemetry } from './http.js';
import { MarketplaceController } from './marketplace.controller.js';
import { MetricsController } from './metrics.controller.js';
import { ReadCache } from './read-cache.js';
import { ReservationsController } from './reservations.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    MarketplaceController,
    ReservationsController,
    ExperimentsController,
    MetricsController,
  ],
  providers: [ApiTelemetry, ReadCache],
})
export class AppModule {}
