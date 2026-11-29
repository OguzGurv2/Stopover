import { experimentDefinitionSchema, ServiceError } from '@stopover/contracts';
import { SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fixedClock, type Clock } from '../clock';
import { createDemoContainer } from './index';
import { noLatency } from './latency';
import { createMemoryStore, DEMO_DB_NAME, openIndexedDbStore, type DemoStore } from './store';

const KEY = SEARCH_CARD_EXPERIMENT.key;

function demo(
  store: DemoStore,
  clock: Clock = fixedClock('2026-12-01T09:00:00.000Z', '2026-12-01'),
) {
  return createDemoContainer({
    clock,
    latency: noLatency,
    openStore: () => Promise.resolve(store),
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<ServiceError> {
  try {
    await promise;
  } catch (error) {
    if (ServiceError.is(error)) return error;
    throw error;
  }
  throw new Error('expected a rejection');
}

describe('demo experiment service', () => {
  it('lists the static config, valid against the contract', async () => {
    const [experiment] = await demo(createMemoryStore()).experiments.listExperiments();
    expect(experiment).toEqual(SEARCH_CARD_EXPERIMENT);
    expect(experimentDefinitionSchema.safeParse(experiment).success).toBe(true);
  });

  it('stops, and starting again begins a new run', async () => {
    const store = createMemoryStore();
    const stopped = await demo(store).experiments.setExperimentStatus({
      key: KEY,
      status: 'stopped',
    });
    expect(stopped).toEqual({
      key: KEY,
      status: 'stopped',
      startedAt: SEARCH_CARD_EXPERIMENT.startedAt,
      stoppedAt: '2026-12-01T09:00:00.000Z',
    });
    const later = fixedClock('2026-12-03T12:00:00.000Z', '2026-12-03');
    const restarted = await demo(store, later).experiments.setExperimentStatus({
      key: KEY,
      status: 'running',
    });
    expect(restarted).toEqual({
      key: KEY,
      status: 'running',
      startedAt: '2026-12-03T12:00:00.000Z',
      stoppedAt: null,
    });
    const [definition] = await demo(store).experiments.listExperiments();
    expect(definition).toMatchObject({ status: 'running', startedAt: '2026-12-03T12:00:00.000Z' });
  });

  it('treats setting the current status as a no-op and refuses to go back to draft', async () => {
    const services = demo(createMemoryStore());
    await expect(
      services.experiments.setExperimentStatus({ key: KEY, status: 'running' }),
    ).resolves.toMatchObject({ status: 'running', startedAt: SEARCH_CARD_EXPERIMENT.startedAt });
    const error = await rejectionOf(
      services.experiments.setExperimentStatus({ key: KEY, status: 'draft' }),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects unknown experiments and invalid input', async () => {
    const services = demo(createMemoryStore());
    expect((await rejectionOf(services.experiments.getExperimentStatus('nope'))).code).toBe(
      'NOT_FOUND',
    );
    expect(
      (
        await rejectionOf(
          services.experiments.setExperimentStatus({
            key: KEY,
            status: 'paused' as 'running',
          }),
        )
      ).code,
    ).toBe('VALIDATION_FAILED');
  });

  it('never downloads the catalog chunk to read experiments', async () => {
    const loadImplementation = vi.fn(() => Promise.reject(new Error('catalog requested')));
    const services = createDemoContainer({
      latency: noLatency,
      openStore: () => Promise.resolve(createMemoryStore()),
      loadImplementation,
    });
    await services.experiments.listExperiments();
    expect(loadImplementation).not.toHaveBeenCalled();
  });

  it('maps a failed experiments chunk to UNAVAILABLE', async () => {
    const services = createDemoContainer({
      latency: noLatency,
      openStore: () => Promise.resolve(createMemoryStore()),
      loadExperiments: () => Promise.reject(new TypeError('Failed to fetch')),
    });
    expect((await rejectionOf(services.experiments.listExperiments())).code).toBe('UNAVAILABLE');
  });
});

describe('IndexedDB experiment overrides', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('persist across store instances (page reloads)', async () => {
    await demo(await openIndexedDbStore()).experiments.setExperimentStatus({
      key: KEY,
      status: 'stopped',
    });
    const [definition] = await demo(await openIndexedDbStore()).experiments.listExperiments();
    expect(definition?.status).toBe('stopped');
  });

  it('upgrade a version 1 database without losing its data', async () => {
    const v1 = await openDB(DEMO_DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('reservations', { keyPath: 'id' }).createIndex(
          'participantId',
          'participantId',
        );
        db.createObjectStore('idempotencyKeys', { keyPath: 'key' });
        db.createObjectStore('events', { keyPath: 'eventId' }).createIndex(
          'occurredAt',
          'occurredAt',
        );
      },
    });
    await v1.put('idempotencyKeys', {
      key: 'kept',
      fingerprint: 'f',
      reservationId: 'r',
      createdAt: 'x',
    });
    v1.close();
    const store = await openIndexedDbStore();
    expect(await store.findIdempotencyRecord('kept')).toMatchObject({ key: 'kept' });
    expect(await store.listExperimentStatuses()).toEqual([]);
  });

  it('complete an empty version 1 database (opened elsewhere before the app)', async () => {
    (await openDB(DEMO_DB_NAME, 1)).close();
    const store = await openIndexedDbStore();
    await expect(store.listReservations()).resolves.toEqual([]);
    await expect(store.listExperimentStatuses()).resolves.toEqual([]);
  });
});
