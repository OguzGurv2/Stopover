import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BRAND, healthResponseSchema } from '@stopover/contracts';
import { HealthController } from './health.controller.js';

describe('GET /health', () => {
  let app: INestApplication;
  let baseUrl: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ controllers: [HealthController] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    await app.listen(0);
    baseUrl = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a body that satisfies the shared contract', async () => {
    const response = await fetch(`${baseUrl.replace('[::1]', 'localhost')}/health`);
    expect(response.status).toBe(200);
    const body: unknown = await response.json();
    expect(healthResponseSchema.parse(body)).toMatchObject({
      status: 'ok',
      service: `${BRAND.slug}-api`,
    });
  });
});
