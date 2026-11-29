import {
  DEFAULT_SEARCH_QUERY,
  type CreateReservationInput,
  type SearchResultPage,
  type ServiceError,
  type RoomType,
} from '@stopover/contracts';
import { addDays, checkAvailability, deriveNightlyInventory, mulberry32 } from '@stopover/domain';
import { catalog, INVENTORY_SEED } from '@stopover/fixtures';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePlatform } from '../../../test/fake-platform';
import { fixedClock } from '../clock';
import { wrapContainer } from '../container';
import { createDemoContainer } from '../demo';
import { noLatency } from '../demo/latency';
import { createMemoryStore } from '../demo/store';
import { createResilienceInterceptor } from '../resilience';
import { createTelemetryInterceptor } from '../telemetry/interceptor';
import { createTelemetryRecorder } from '../telemetry/recorder';
import {
  allOff,
  applyPreset,
  DEFAULT_FAULT_CONFIG,
  DEFAULT_FAULT_SETTINGS,
  FAULT_PRESETS,
  parseFaultConfig,
  serialiseFaultConfig,
  type FaultSettings,
} from './config';
import { createInjector } from './inject';
import { createFaultInterceptor } from './interceptor';
import { activeScenarios, FAULTS_STORAGE_KEY, faultsRaw, subscribeFaults } from './state';
import { writeFaultsRaw } from './write';

const TODAY = '2027-01-11';
const EMPTY_PAGE: SearchResultPage = { items: [], total: 0, pageSize: 12, nextCursor: null };
const clock = fixedClock('2027-01-11T09:30:00.000Z', TODAY);
const participantId = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

function enable(patch: Parameters<typeof applyPreset>[1], seed = 1) {
  writeFaultsRaw(
    serialiseFaultConfig({
      ...DEFAULT_FAULT_CONFIG,
      seed,
      settings: applyPreset(DEFAULT_FAULT_SETTINGS, patch),
    }),
  );
}

/** The production chain over a real demo backend, with short deadlines and no backoff. */
function chain(options: { deadlineMs?: number } = {}) {
  const recorder = createTelemetryRecorder({ openStore: null });
  const store = createMemoryStore();
  const demo = createDemoContainer({
    clock,
    latency: noLatency,
    openStore: () => Promise.resolve(store),
  });
  const services = wrapContainer(demo, [
    createTelemetryInterceptor(recorder),
    createResilienceInterceptor({
      random: mulberry32(3),
      baseDelayMs: 1,
      maxDelayMs: 2,
      deadlineMs: () => options.deadlineMs ?? 80,
    }),
    createFaultInterceptor(() => Promise.resolve(createInjector())),
  ]);
  return { services, recorder, store };
}

function singleUnitBooking(): CreateReservationInput {
  const room = catalog.roomTypes.find((r: RoomType) => r.maxGuests >= 2)!;
  for (let offset = 10; offset < 120; offset++) {
    const checkIn = addDays(TODAY, offset);
    if (deriveNightlyInventory(INVENTORY_SEED, room, checkIn) >= 1) {
      const checkOut = addDays(checkIn, 1);
      const quote = checkAvailability(
        catalog,
        {
          accommodationId: room.accommodationId,
          roomTypeId: room.id,
          checkIn,
          checkOut,
          guests: 2,
        },
        { seed: INVENTORY_SEED, today: TODAY },
      ).rooms[0]!.price!.totalCents;
      return {
        participantId,
        accommodationId: room.accommodationId,
        roomTypeId: room.id,
        checkIn,
        checkOut,
        guests: 2,
        expectedTotalCents: quote,
      };
    }
  }
  throw new Error('test setup: no free night');
}

beforeEach(() => writeFaultsRaw(null));
afterEach(() => writeFaultsRaw(null));

describe('fault configuration', () => {
  it('parses junk as "no faults" and clamps out-of-range values', () => {
    expect(parseFaultConfig('not json')).toEqual(DEFAULT_FAULT_CONFIG);
    const parsed = parseFaultConfig(
      JSON.stringify({
        seed: -4,
        settings: {
          latency: { enabled: true, addMs: 99_999 },
          partial: { enabled: 'yes', reviewsRate: 3 },
          timeout: { scope: 'nope' },
        },
      }),
    );
    expect(parsed.seed).toBe(0);
    expect(parsed.settings.latency).toEqual({ enabled: true, addMs: 10_000, jitterMs: 200 });
    expect(parsed.settings.partial).toEqual({
      enabled: false,
      reviewsRate: 1,
      availabilityRate: 1,
    });
    expect(parsed.settings.timeout.scope).toBe('both');
  });

  it('applies a preset with everything else off, and keeps settings when switched off', () => {
    const outage = FAULT_PRESETS.find((p) => p.id === 'outage')!;
    const on = applyPreset(
      { ...DEFAULT_FAULT_SETTINGS, latency: { enabled: true, addMs: 900, jitterMs: 0 } },
      outage.patch,
    );
    expect(on.outage.enabled).toBe(true);
    expect(on.latency).toEqual({ enabled: false, addMs: 900, jitterMs: 0 });
    const off: FaultSettings = allOff(on);
    expect(Object.values(off).every((s: { enabled: boolean }) => !s.enabled)).toBe(true);
  });

  it('lists active scenarios and notifies subscribers in this tab', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeFaults(listener);
    enable({ outage: { enabled: true }, conflict: { enabled: true } });
    expect(activeScenarios()).toEqual(['outage', 'conflict']);
    expect(listener).toHaveBeenCalled();
    expect(window.localStorage.getItem(FAULTS_STORAGE_KEY)).toContain('"outage"');
    unsubscribe();
  });

  it('picks up changes another tab made through the storage event', () => {
    window.localStorage.setItem(
      FAULTS_STORAGE_KEY,
      serialiseFaultConfig({
        ...DEFAULT_FAULT_CONFIG,
        settings: applyPreset(DEFAULT_FAULT_SETTINGS, { latency: { enabled: true } }),
      }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: FAULTS_STORAGE_KEY }));
    expect(activeScenarios(faultsRaw())).toEqual(['latency']);
  });
});

describe('fault gate', () => {
  it('passes calls straight through, without loading the injector, while everything is off', async () => {
    const load = vi.fn(() => Promise.resolve(createInjector()));
    const searchStays = vi.fn(() => Promise.resolve(EMPTY_PAGE));
    const services = wrapContainer(fakePlatform({ marketplace: { searchStays } }).services, [
      createFaultInterceptor(load),
    ]);
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect(load).not.toHaveBeenCalled();
    enable({ outage: { enabled: true }, latency: { enabled: false } });
    writeFaultsRaw(
      serialiseFaultConfig({ ...DEFAULT_FAULT_CONFIG, settings: allOff(DEFAULT_FAULT_SETTINGS) }),
    );
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect(load).not.toHaveBeenCalled();
  });

  it('never touches events, experiments or metrics', async () => {
    enable({ outage: { enabled: true } });
    const { services } = chain();
    await expect(services.events.list({})).resolves.toEqual([]);
    await expect(services.experiments.listExperiments()).resolves.not.toHaveLength(0);
  });
});

describe('scenarios against the demo backend', () => {
  it('backend unavailable: every attempt fails, the call fails after two retries, telemetry says so', async () => {
    enable({ outage: { enabled: true } });
    const { services, recorder } = chain();
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    const [record] = await recorder.list();
    expect(record).toMatchObject({
      outcome: 'error',
      errorCode: 'UNAVAILABLE',
      attempts: 3,
      faults: ['outage'],
      retriedOn: ['UNAVAILABLE', 'UNAVAILABLE'],
    });
  });

  it('recovers on the next call once switched off', async () => {
    enable({ outage: { enabled: true } });
    const { services } = chain();
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY).catch(() => undefined);
    writeFaultsRaw(null);
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).resolves.toHaveProperty(
      'total',
    );
  });

  it('partial failure: reviews fail while search and availability work', async () => {
    enable({ partial: { enabled: true, reviewsRate: 1, availabilityRate: 0 } });
    const { services } = chain();
    await expect(services.marketplace.getStay('lis-003')).rejects.toMatchObject({
      code: 'UNAVAILABLE',
      message: expect.stringContaining('review service') as unknown,
    });
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).resolves.toHaveProperty(
      'total',
    );
  });

  it('partial failure at a rate is deterministic for a seed, and retries hide most of it', async () => {
    const outcomes = async (seed: number) => {
      enable({ partial: { enabled: true, reviewsRate: 0.5, availabilityRate: 0 } }, seed);
      const { services, recorder } = chain();
      for (let i = 0; i < 12; i++)
        await services.marketplace.getStay('lis-003').catch(() => undefined);
      return (await recorder.list()).map((r) => `${r.outcome}/${r.attempts}`);
    };
    const first = await outcomes(9);
    expect(await outcomes(9)).toEqual(first);
    // With three attempts at 50 %, about one call in eight still fails.
    expect(first.filter((o) => o.startsWith('error')).length).toBeLessThan(6);
    expect(first.some((o) => !o.endsWith('/1'))).toBe(true);
  });

  it('slower responses: adds the configured delay', async () => {
    enable({ latency: { enabled: true, addMs: 60, jitterMs: 0 } });
    const { services, recorder } = chain({ deadlineMs: 1_000 });
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect((await recorder.list())[0]!.durationMs).toBeGreaterThanOrEqual(55);
  });

  it('latency beyond the deadline becomes TIMEOUT', async () => {
    enable({ latency: { enabled: true, addMs: 200, jitterMs: 0 } });
    const { services } = chain({ deadlineMs: 40 });
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });

  it('cache misses: reads skip the cache and say so', async () => {
    const { services, recorder } = chain();
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    enable({ 'cache-miss': { enabled: true } });
    await services.marketplace.searchStays(DEFAULT_SEARCH_QUERY);
    expect((await recorder.list()).map((r) => r.cache)).toEqual(['miss', 'hit', 'bypass']);
  });

  it('reservation conflict: forced, not retried, and nothing is written', async () => {
    enable({ conflict: { enabled: true, rate: 1 } });
    const { services } = chain();
    await expect(
      services.reservations.createReservation(singleUnitBooking(), {
        idempotencyKey: 'conflict-key-1',
      }),
    ).rejects.toMatchObject({ code: 'RESERVATION_CONFLICT' });
    expect(await services.reservations.listReservations({ participantId })).toEqual([]);
  });

  it('booking timeout: the reservation is saved once, retries never duplicate it, and the same key finds it', async () => {
    enable({ timeout: { enabled: true, rate: 1, scope: 'booking' } });
    const { services, recorder } = chain({ deadlineMs: 60 });
    const input = singleUnitBooking();
    const error = await services.reservations
      .createReservation(input, { idempotencyKey: 'timeout-key-1' })
      .catch((e: unknown) => e as ServiceError);
    expect(error).toMatchObject({ code: 'TIMEOUT' });
    expect((await recorder.list())[0]).toMatchObject({
      attempts: 3,
      retriedOn: ['TIMEOUT', 'TIMEOUT'],
    });
    // Three attempts reached the backend; idempotency kept it to one reservation.
    const stored = await services.reservations.listReservations({ participantId });
    expect(stored).toHaveLength(1);

    writeFaultsRaw(null);
    const reconciled = await services.reservations.createReservation(input, {
      idempotencyKey: 'timeout-key-1',
    });
    expect(reconciled).toEqual(stored[0]);
    expect(await services.reservations.listReservations({ participantId })).toHaveLength(1);
  });

  it('timeouts on reads leave booking alone', async () => {
    enable({ timeout: { enabled: true, rate: 1, scope: 'reads' } });
    const { services } = chain({ deadlineMs: 40 });
    await expect(services.marketplace.searchStays(DEFAULT_SEARCH_QUERY)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
    await expect(
      services.reservations.createReservation(singleUnitBooking(), {
        idempotencyKey: 'reads-only-1',
      }),
    ).resolves.toMatchObject({ status: 'confirmed' });
  });
});

describe('injector', () => {
  const call = (operation: 'searchStays' | 'getStay') => ({
    call: {
      service: 'marketplace' as const,
      method: operation,
      args: [{}, {}],
      context: { attempts: 1, retriedOn: [], faults: [] },
    },
    policy: {
      operation,
      optionsIndex: 1,
      deadlineMs: 100,
      retry: 'idempotent' as const,
      cacheable: true,
    },
  });

  it('draws from the injected generator', async () => {
    const injector = createInjector(() => 0.99);
    const raw = serialiseFaultConfig({
      ...DEFAULT_FAULT_CONFIG,
      settings: applyPreset(DEFAULT_FAULT_SETTINGS, {
        partial: { enabled: true, reviewsRate: 0.5 },
      }),
    });
    const { call: c, policy } = call('getStay');
    const proceed = vi.fn(() => Promise.resolve('ok'));
    await expect(
      injector.inject(c, policy, raw, proceed as Parameters<typeof injector.inject>[3]),
    ).resolves.toBe('ok');
    const unlucky = createInjector(() => 0.1);
    await expect(
      unlucky.inject(c, policy, raw, proceed as Parameters<typeof injector.inject>[3]),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });
});
