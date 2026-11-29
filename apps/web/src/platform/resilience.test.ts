import {
  DEFAULT_SEARCH_QUERY,
  ServiceError,
  type CallOptions,
  type CreateReservationInput,
  type ErrorCode,
  type SearchResultPage,
  type ServiceContainer,
} from '@stopover/contracts';
import { mulberry32 } from '@stopover/domain';
import { describe, expect, it, vi } from 'vitest';
import { fakePlatform } from '../../test/fake-platform';
import { wrapContainer, type ServiceCall, type ServiceInterceptor } from './container';
import { backoffDelayMs, createResilienceInterceptor } from './resilience';

const page: SearchResultPage = { items: [], total: 0, pageSize: 12, nextCursor: null };

/** A container whose searchStays fails with `codes` in order, then succeeds. */
function flaky(codes: ErrorCode[]) {
  const calls: (CallOptions | undefined)[] = [];
  const searchStays = vi.fn((_query: unknown, options?: CallOptions) => {
    calls.push(options);
    const code = codes.shift();
    return code
      ? Promise.reject(new ServiceError(code, `failed with ${code}`))
      : Promise.resolve(page);
  });
  return { searchStays, calls };
}

function services(overrides: Parameters<typeof fakePlatform>[0], spy?: ServiceInterceptor) {
  const resilience = createResilienceInterceptor({
    random: mulberry32(7),
    baseDelayMs: 1,
    maxDelayMs: 4,
    deadlineMs: () => 40,
  });
  return wrapContainer(fakePlatform(overrides).services, spy ? [spy, resilience] : [resilience]);
}

describe('backoff', () => {
  it('draws full-jitter delays in [0, base × 2^retry), capped', () => {
    expect(backoffDelayMs(1, () => 0)).toBe(0);
    expect(backoffDelayMs(1, () => 0.999_999)).toBeCloseTo(400, 2);
    expect(backoffDelayMs(2, () => 0.5)).toBe(400);
    expect(backoffDelayMs(5, () => 0.999_999)).toBeCloseTo(2_000, 2); // capped
  });

  it('is deterministic for a seeded generator', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const delays = (random: () => number) => [1, 2].map((r) => backoffDelayMs(r, random));
    expect(delays(a)).toEqual(delays(b));
  });
});

describe('bounded retries', () => {
  it('retries a read on UNAVAILABLE and TIMEOUT, at most twice', async () => {
    const { searchStays } = flaky(['UNAVAILABLE', 'TIMEOUT']);
    const result = await services({ marketplace: { searchStays } }).marketplace.searchStays(
      DEFAULT_SEARCH_QUERY,
    );
    expect(result).toEqual(page);
    expect(searchStays).toHaveBeenCalledTimes(3);

    const always = flaky(['UNAVAILABLE', 'UNAVAILABLE', 'UNAVAILABLE', 'UNAVAILABLE']);
    await expect(
      services({ marketplace: { searchStays: always.searchStays } }).marketplace.searchStays(
        DEFAULT_SEARCH_QUERY,
      ),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(always.searchStays).toHaveBeenCalledTimes(3);
  });

  it.each<ErrorCode>(['VALIDATION_FAILED', 'NOT_FOUND', 'INTERNAL'])(
    'never retries %s',
    async (code) => {
      const { searchStays } = flaky([code]);
      await expect(
        services({ marketplace: { searchStays } }).marketplace.searchStays(DEFAULT_SEARCH_QUERY),
      ).rejects.toMatchObject({ code });
      expect(searchStays).toHaveBeenCalledTimes(1);
    },
  );

  it('retries reservation creation with the same idempotency key, and never on a conflict', async () => {
    const keys: string[] = [];
    const reservation = { id: 'r1' };
    let failures = 2;
    const createReservation = vi.fn(
      (_input: CreateReservationInput, options: { idempotencyKey: string }) => {
        keys.push(options.idempotencyKey);
        return failures-- > 0
          ? Promise.reject(new ServiceError('TIMEOUT', 'late'))
          : Promise.resolve(reservation);
      },
    ) as unknown as ServiceContainer['reservations']['createReservation'];
    const wrapped = services({ reservations: { createReservation } });
    await expect(
      wrapped.reservations.createReservation({} as CreateReservationInput, {
        idempotencyKey: 'attempt-key-1',
      }),
    ).resolves.toBe(reservation);
    expect(keys).toEqual(['attempt-key-1', 'attempt-key-1', 'attempt-key-1']);

    const conflict = vi.fn(() =>
      Promise.reject(new ServiceError('RESERVATION_CONFLICT', 'lost the race')),
    );
    await expect(
      services({ reservations: { createReservation: conflict } }).reservations.createReservation(
        {} as CreateReservationInput,
        { idempotencyKey: 'attempt-key-2' },
      ),
    ).rejects.toMatchObject({ code: 'RESERVATION_CONFLICT' });
    expect(conflict).toHaveBeenCalledTimes(1);
  });

  it('does not retry cancellation (not in the approved policy)', async () => {
    const cancelReservation = vi.fn(() => Promise.reject(new ServiceError('UNAVAILABLE', 'down')));
    await expect(
      services({ reservations: { cancelReservation } }).reservations.cancelReservation({
        reservationId: 'x',
        participantId: 'y',
      }),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    expect(cancelReservation).toHaveBeenCalledTimes(1);
  });

  it('records attempts and the codes that were retried on the call context', async () => {
    const seen: ServiceCall[] = [];
    const spy: ServiceInterceptor = async (call, proceed) => {
      seen.push(call);
      return proceed();
    };
    const { searchStays } = flaky(['TIMEOUT', 'UNAVAILABLE']);
    await services({ marketplace: { searchStays } }, spy).marketplace.searchStays(
      DEFAULT_SEARCH_QUERY,
    );
    expect(seen[0]!.context.attempts).toBe(3);
    expect(seen[0]!.context.retriedOn).toEqual(['TIMEOUT', 'UNAVAILABLE']);
  });

  it('leaves events, experiments and metrics alone', async () => {
    const track = vi.fn(() => Promise.reject(new ServiceError('UNAVAILABLE', 'down')));
    await expect(services({ events: { track } }).events.track([])).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    expect(track).toHaveBeenCalledTimes(1);
  });
});

describe('deadlines', () => {
  it('times an attempt out with TIMEOUT even if the adapter ignores its signal', async () => {
    const searchStays = vi.fn(() => new Promise<never>(() => undefined));
    const started = performance.now();
    await expect(
      services({ marketplace: { searchStays } }).marketplace.searchStays(DEFAULT_SEARCH_QUERY),
    ).rejects.toMatchObject({ code: 'TIMEOUT', details: { timeoutMs: 40 } });
    // Three attempts of 40 ms plus at most 1 + 2 ms of backoff.
    expect(searchStays).toHaveBeenCalledTimes(3);
    expect(performance.now() - started).toBeGreaterThanOrEqual(110);
  });

  it('hands the adapter one signal that aborts at the deadline', async () => {
    let received: AbortSignal | undefined;
    const searchStays = vi.fn((_q: unknown, options?: CallOptions) => {
      received = options?.signal;
      return new Promise<never>(() => undefined);
    });
    await services({ marketplace: { searchStays } })
      .marketplace.searchStays(DEFAULT_SEARCH_QUERY)
      .catch(() => undefined);
    expect(received?.aborted).toBe(true);
    expect(ServiceError.is(received?.reason) && received.reason.code).toBe('TIMEOUT');
  });

  it("rejects with the caller's AbortError at once, without retrying", async () => {
    const controller = new AbortController();
    const searchStays = vi.fn((_q: unknown, options?: CallOptions) => {
      setTimeout(() => controller.abort(), 5);
      return new Promise<never>((_, reject) =>
        options?.signal?.addEventListener('abort', () => reject(new Error('adapter saw abort'))),
      );
    });
    await expect(
      services({ marketplace: { searchStays } }).marketplace.searchStays(DEFAULT_SEARCH_QUERY, {
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(searchStays).toHaveBeenCalledTimes(1);
  });

  it('stops waiting in a backoff when the caller aborts', async () => {
    const controller = new AbortController();
    const resilience = createResilienceInterceptor({
      random: () => 0.999,
      baseDelayMs: 5_000,
      maxDelayMs: 10_000,
    });
    const searchStays = vi.fn(() => {
      setTimeout(() => controller.abort(), 10);
      return Promise.reject(new ServiceError('UNAVAILABLE', 'down'));
    });
    const wrapped = wrapContainer(fakePlatform({ marketplace: { searchStays } }).services, [
      resilience,
    ]);
    const started = performance.now();
    await expect(
      wrapped.marketplace.searchStays(DEFAULT_SEARCH_QUERY, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(performance.now() - started).toBeLessThan(1_000);
    expect(searchStays).toHaveBeenCalledTimes(1);
  });
});
