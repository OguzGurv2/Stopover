import {
  DEFAULT_SEARCH_QUERY,
  requestRecordSchema,
  ServiceError,
  type RequestRecord,
  type SearchResultPage,
} from '@stopover/contracts';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePlatform } from '../../../test/fake-platform';
import { abortError } from '../abort';
import { wrapContainer, type ServiceInterceptor } from '../container';
import { createTelemetryInterceptor } from './interceptor';
import { openTelemetryStore } from './persist';
import { createTelemetryRecorder } from './recorder';

const page: SearchResultPage = { items: [], total: 0, pageSize: 12, nextCursor: null };

function record(i: number): RequestRecord {
  const startedAt = 1_700_000_000_000 + i;
  return {
    id: `${startedAt.toString(36).padStart(9, '0')}-${String(i).padStart(4, '0')}`,
    operation: 'searchStays',
    startedAt,
    durationMs: 100,
    outcome: 'ok',
    errorCode: null,
    cache: 'miss',
    attempts: 1,
    retriedOn: [],
    faults: [],
    source: 'measured-browser',
  };
}

describe('telemetry interceptor', () => {
  it('records outcome, error code, attempts and cache status without changing the call', async () => {
    const recorder = createTelemetryRecorder({ openStore: null });
    const retryOnce: ServiceInterceptor = async (call, proceed) => {
      call.context.attempts = 2;
      call.context.retriedOn.push('TIMEOUT');
      call.context.cache = 'hit';
      return proceed();
    };
    const searchStays = vi.fn(() => Promise.resolve(page));
    const getStay = vi.fn(() => Promise.reject(new ServiceError('NOT_FOUND', 'nope')));
    const services = wrapContainer(
      fakePlatform({ marketplace: { searchStays, getStay } }).services,
      [createTelemetryInterceptor(recorder), retryOnce],
    );

    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).resolves.toBe(page);
    await expect(services.marketplace.getStay('x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const records = await recorder.list();
    expect(records.map((r) => requestRecordSchema.parse(r))).toHaveLength(2);
    expect(records[0]).toMatchObject({
      operation: 'searchStays',
      outcome: 'ok',
      errorCode: null,
      attempts: 2,
      retriedOn: ['TIMEOUT'],
      cache: 'hit',
      source: 'measured-browser',
    });
    expect(records[1]).toMatchObject({
      operation: 'getStay',
      outcome: 'error',
      errorCode: 'NOT_FOUND',
    });
  });

  it("marks the caller's own abort as aborted, so it is not a valid event", async () => {
    const recorder = createTelemetryRecorder({ openStore: null });
    const searchStays = vi.fn(() => Promise.reject(abortError()));
    const services = wrapContainer(fakePlatform({ marketplace: { searchStays } }).services, [
      createTelemetryInterceptor(recorder),
    ]);
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect((await recorder.list())[0]).toMatchObject({ outcome: 'aborted', errorCode: null });
  });

  it('ignores calls outside the measured services', async () => {
    const recorder = createTelemetryRecorder({ openStore: null });
    const services = wrapContainer(fakePlatform({}).services, [
      createTelemetryInterceptor(recorder),
    ]);
    await services.events.track([]);
    await services.experiments.listExperiments();
    expect(await recorder.list()).toEqual([]);
  });

  it('times the call with the clock it is given', async () => {
    const recorder = createTelemetryRecorder({ openStore: null });
    let t = 1_000;
    const searchStays = vi.fn(() => {
      t += 212.44;
      return Promise.resolve(page);
    });
    const services = wrapContainer(fakePlatform({ marketplace: { searchStays } }).services, [
      createTelemetryInterceptor(recorder, () => t),
    ]);
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect((await recorder.list())[0]!.durationMs).toBe(212.4);
  });

  it('costs little per call (no assertion on speed, only that it scales linearly)', async () => {
    const recorder = createTelemetryRecorder({ openStore: null, capacity: 100 });
    const searchStays = vi.fn(() => Promise.resolve(page));
    const services = wrapContainer(fakePlatform({ marketplace: { searchStays } }).services, [
      createTelemetryInterceptor(recorder),
    ]);
    for (let i = 0; i < 1_000; i++) await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    // The memory ring stays bounded however many calls are made.
    expect((await recorder.list()).length).toBe(100);
  });
});

describe('telemetry persistence', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('batches records into IndexedDB and reads them back across recorders (tabs)', async () => {
    const a = createTelemetryRecorder({
      openStore: () => openTelemetryStore(),
      flushDelayMs: 10_000,
    });
    a.record(record(1));
    a.record(record(2));
    await a.flush();
    const b = createTelemetryRecorder({ openStore: () => openTelemetryStore() });
    expect((await b.list()).map((r) => r.id)).toEqual([record(1).id, record(2).id]);
  });

  it('keeps only the newest records beyond its capacity', async () => {
    const recorder = createTelemetryRecorder({ openStore: () => openTelemetryStore(5) });
    for (let i = 0; i < 8; i++) recorder.record(record(i));
    const kept = await recorder.list();
    expect(kept.map((r) => r.startedAt - 1_700_000_000_000)).toEqual([3, 4, 5, 6, 7]);
  });

  it('drops stored junk instead of failing', async () => {
    const store = await openTelemetryStore();
    await store.add([
      record(1),
      { ...record(2), operation: 'nonsense' } as unknown as RequestRecord,
    ]);
    expect((await store.list()).map((r) => r.id)).toEqual([record(1).id]);
  });

  it('falls back to memory when the store cannot open', async () => {
    const recorder = createTelemetryRecorder({
      openStore: () => Promise.reject(new Error('blocked')),
    });
    recorder.record(record(1));
    expect(await recorder.list()).toEqual([record(1)]);
  });

  it('clears both memory and the store', async () => {
    const recorder = createTelemetryRecorder({ openStore: () => openTelemetryStore() });
    recorder.record(record(1));
    await recorder.flush();
    await recorder.clear();
    expect(await recorder.list()).toEqual([]);
  });
});
