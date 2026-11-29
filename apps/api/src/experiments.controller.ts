import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query } from '@nestjs/common';
import {
  API_ROUTES,
  ServiceError,
  eventListQuerySchema,
  experimentStatusInfoSchema,
  productEventSchema,
  setExperimentStatusInputSchema,
  slugIdSchema,
  type ExperimentDefinition,
} from '@stopover/contracts';
import { EXPERIMENTS, transitionExperiment } from '@stopover/experimentation';
import { z } from 'zod';
import { DatabaseService } from './database/database.service.js';
import { parse } from './http.js';

const eventBatch = z.strictObject({ events: z.array(productEventSchema).max(100) });
const eventQuery = z.preprocess((input) => {
  if (typeof input !== 'object' || input === null) return input;
  const query = { ...input } as Record<string, unknown>;
  if (typeof query.types === 'string') query.types = [query.types];
  if (typeof query.limit === 'string' && /^\d+$/.test(query.limit))
    query.limit = Number(query.limit);
  return query;
}, eventListQuerySchema);

function statusOf({ key, status, startedAt, stoppedAt }: ExperimentDefinition) {
  return { key, status, startedAt, stoppedAt };
}

function definitionFor(key: unknown): ExperimentDefinition {
  const id = parse(slugIdSchema, key);
  const definition = EXPERIMENTS.find((entry) => entry.key === id);
  if (!definition) throw new ServiceError('NOT_FOUND', `No experiment "${id}"`);
  return definition;
}

function statusOverride(row: {
  key: string;
  status: string;
  startedAt: Date | null;
  stoppedAt: Date | null;
}) {
  return experimentStatusInfoSchema.parse({
    ...row,
    startedAt: row.startedAt?.toISOString() ?? null,
    stoppedAt: row.stoppedAt?.toISOString() ?? null,
  });
}

@Controller()
export class ExperimentsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Post(API_ROUTES.trackEvents.path)
  @HttpCode(200)
  async track(@Body() body: unknown) {
    const { events } = parse(eventBatch, body);
    if (events.some((event) => event.source !== 'local-api')) {
      throw ServiceError.validation([
        { path: 'events.source', message: 'Expected local-api events' },
      ]);
    }
    if (events.length === 0) return { accepted: 0, duplicates: 0 };
    const { count } = await this.db.client.productEvent.createMany({
      data: events.map((event) => ({
        eventId: event.eventId,
        source: event.source,
        type: event.type,
        participantId: event.participantId,
        experimentKey: event.experiment?.experimentKey ?? null,
        occurredAt: new Date(event.occurredAt),
        payload: event,
      })),
      skipDuplicates: true,
    });
    return { accepted: count, duplicates: events.length - count };
  }

  @Get(API_ROUTES.listEvents.path)
  async events(@Query() params: unknown) {
    const query = parse(eventQuery, params);
    const rows = await this.db.client.productEvent.findMany({
      where: {
        ...(query.source === undefined ? {} : { source: query.source }),
        ...(query.types === undefined ? {} : { type: { in: query.types } }),
        ...(query.experimentKey === undefined ? {} : { experimentKey: query.experimentKey }),
        ...(query.participantId === undefined ? {} : { participantId: query.participantId }),
      },
      orderBy: [{ occurredAt: 'asc' }, { eventId: 'asc' }],
      ...(query.limit === undefined ? {} : { take: query.limit }),
      select: { payload: true },
    });
    return rows.map(({ payload }) => productEventSchema.parse(payload));
  }

  @Get(API_ROUTES.listExperiments.path)
  async experiments() {
    const rows = await this.db.client.experimentOverride.findMany();
    const overrides = new Map(rows.map((row) => [row.key, statusOverride(row)]));
    return EXPERIMENTS.map((definition) => ({ ...definition, ...overrides.get(definition.key) }));
  }

  @Get(API_ROUTES.getExperimentStatus.path)
  async status(@Param('experimentKey') key: string) {
    const definition = definitionFor(key);
    const row = await this.db.client.experimentOverride.findUnique({ where: { key } });
    return row ? statusOverride(row) : statusOf(definition);
  }

  @Put(API_ROUTES.setExperimentStatus.path)
  async setStatus(@Param('experimentKey') key: string, @Body() body: unknown) {
    const input = parse(setExperimentStatusInputSchema, body);
    if (input.key !== key)
      throw ServiceError.validation([{ path: 'key', message: 'Must match the URL' }]);
    const definition = definitionFor(key);
    return this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('stopover:experiment:' || ${key}, 0))::text`;
      const row = await tx.experimentOverride.findUnique({ where: { key } });
      const current = row ? statusOverride(row) : statusOf(definition);
      const next = transitionExperiment(current, input.status, new Date().toISOString());
      if (next !== current) {
        const values = {
          status: next.status,
          startedAt: next.startedAt === null ? null : new Date(next.startedAt),
          stoppedAt: next.stoppedAt === null ? null : new Date(next.stoppedAt),
        };
        await tx.experimentOverride.upsert({
          where: { key },
          update: values,
          create: { key, ...values },
        });
      }
      return next;
    });
  }
}
