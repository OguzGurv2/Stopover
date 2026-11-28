import {
  cancelReservationInputSchema,
  eventListQuerySchema,
  idempotencyKeySchema,
  listReservationsQuerySchema,
  productEventSchema,
  ServiceError,
  type CreateReservationInput,
  type EventService,
  type ExperimentService,
  type MarketplaceService,
  type Reservation,
  type ReservationService,
  type ServiceContainer,
} from '@stopover/contracts';
import { buildReservation, cancelReservation, reservationFingerprint } from '@stopover/domain';
import { systemClock, type Clock } from '../clock';
import { randomUuid } from '../ids';
import { createSimulatedLatency, type DemoOperation, type LatencyModel } from './latency';
import { loadEngine, loadReviews, type DemoEngine } from './load';
import { createRunner } from './runner';
import { openDemoStore, type DemoStore } from './store';

export type { DemoStore } from './store';
export { createMemoryStore } from './store';
export { createSimulatedLatency, noLatency, SIMULATED_BASE_LATENCY_MS } from './latency';

export interface DemoContainerOptions {
  clock?: Clock;
  latency?: LatencyModel;
  timeoutMs?: Partial<Record<DemoOperation, number>>;
  /** Defaults to IndexedDB with an in-memory fallback. */
  openStore?: () => Promise<DemoStore>;
  loadEngine?: () => Promise<DemoEngine>;
  loadReviews?: typeof loadReviews;
  newId?: () => string;
}

/** Reports which storage the demo ended up with, so the UI can warn about the memory fallback. */
export interface DemoStorageInfo {
  storageKind(): Promise<DemoStore['kind']>;
}

/**
 * The public demo's services: `@stopover/domain` running in the browser over the committed
 * catalog, with reservations and events in IndexedDB. Everything is lazy: creating the container
 * touches no storage and loads no data.
 */
export function createDemoContainer(
  options: DemoContainerOptions = {},
): ServiceContainer & DemoStorageInfo {
  const clock = options.clock ?? systemClock;
  const engineLoader = options.loadEngine ?? loadEngine;
  const reviewsLoader = options.loadReviews ?? loadReviews;
  const newId = options.newId ?? randomUuid;
  const run = createRunner({
    latency: options.latency ?? createSimulatedLatency(),
    timeoutMs: options.timeoutMs,
  });

  let storePromise: Promise<DemoStore> | null = null;
  const store = () => (storePromise ??= (options.openStore ?? openDemoStore)());

  /** Domain context: today's date and every stored reservation (they reduce inventory). */
  const context = async (engine: DemoEngine) => ({
    seed: engine.seed,
    today: clock.today(),
    reservations: await (await store()).listReservations(),
  });

  const marketplace: MarketplaceService = {
    searchStays: (query, opts) =>
      run('searchStays', opts?.signal, async () => {
        const engine = await engineLoader();
        return engine.search(query, await context(engine));
      }),
    getStay: (accommodationId, opts) =>
      run('getStay', opts?.signal, async () => {
        const [engine, reviews] = await Promise.all([engineLoader(), reviewsLoader()]);
        return engine.detail(accommodationId, reviews);
      }),
    checkAvailability: (request, opts) =>
      run('checkAvailability', opts?.signal, async () => {
        const engine = await engineLoader();
        return engine.availability(request, await context(engine));
      }),
  };

  const reservations: ReservationService = {
    /**
     * EMULATED idempotency, for one browser profile only:
     * 1. a key seen before with the same payload replays the stored reservation; with a
     *    different payload it is IDEMPOTENCY_KEY_REUSED;
     * 2. a preflight check runs every business rule against the current reservations
     *    (NOT_AVAILABLE, PRICE_CHANGED, VALIDATION_FAILED, NOT_FOUND);
     * 3. one IndexedDB read-write transaction re-checks the key and availability and writes the
     *    reservation and the key together. Losing the unit between 2 and 3 is
     *    RESERVATION_CONFLICT.
     * Once step 3 starts the write is not cancelled by the signal: like a request that reached
     * the server, it either commits or not, and a retry with the same key finds the result.
     */
    createReservation: (input, opts) =>
      run('createReservation', opts.signal, async (signal) => {
        const key = idempotencyKeySchema.safeParse(opts.idempotencyKey);
        if (!key.success) throw ServiceError.fromZodError(key.error, 'Invalid idempotency key');
        const fingerprint = reservationFingerprint(input);
        const db = await store();

        const previous = await db.findIdempotencyRecord(key.data);
        if (previous) {
          const { reservation } = await db.commitReservation({
            key: key.data,
            fingerprint,
            decide: () => {
              throw new ServiceError('INTERNAL', 'Idempotency record without its reservation');
            },
          });
          return reservation;
        }

        const engine = await engineLoader();
        engine.prepare(input, await context(engine));
        signal.throwIfAborted();

        const { reservation } = await db.commitReservation({
          key: key.data,
          fingerprint,
          decide: (current) => commitDecision(engine, input, current),
        });
        return reservation;
      }),

    cancelReservation: (input, opts) =>
      run('cancelReservation', opts?.signal, async () => {
        const parsed = cancelReservationInputSchema.safeParse(input);
        if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
        const updated = await (
          await store()
        ).updateReservation(parsed.data.reservationId, (reservation) =>
          cancelReservation(reservation, {
            participantId: parsed.data.participantId,
            now: clock.now().toISOString(),
            today: clock.today(),
          }),
        );
        if (!updated) {
          throw new ServiceError('NOT_FOUND', 'No such reservation', {
            details: { reservationId: parsed.data.reservationId },
          });
        }
        return updated;
      }),

    listReservations: (query, opts) =>
      run('listReservations', opts?.signal, async () => {
        const parsed = listReservationsQuerySchema.safeParse(query);
        if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
        const all = await (await store()).listReservations();
        return all
          .filter((r) => r.participantId === parsed.data.participantId)
          .sort((a, b) =>
            a.createdAt === b.createdAt
              ? b.id.localeCompare(a.id)
              : a.createdAt < b.createdAt
                ? 1
                : -1,
          );
      }),
  };

  const events: EventService = {
    track: (batch, opts) =>
      run('track', opts?.signal, async () => {
        const parsed = productEventSchema.array().safeParse(batch);
        if (!parsed.success) throw ServiceError.fromZodError(parsed.error, 'Invalid events');
        return (await store()).addEvents(parsed.data);
      }),
    list: (query, opts) =>
      run('listEvents', opts?.signal, async () => {
        const parsed = eventListQuerySchema.safeParse(query);
        if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
        return (await store()).listEvents(parsed.data);
      }),
  };

  /** Experiments arrive in a later phase; until then there are none. */
  const experiments: ExperimentService = {
    listExperiments: (opts) => run('experiments', opts?.signal, () => []),
    getExperimentStatus: (key, opts) =>
      run('experiments', opts?.signal, () => {
        throw new ServiceError('NOT_FOUND', `No experiment "${key}"`, { details: { key } });
      }),
    setExperimentStatus: (input, opts) =>
      run('experiments', opts?.signal, () => {
        throw new ServiceError('NOT_FOUND', `No experiment "${input.key}"`, {
          details: { key: input.key },
        });
      }),
  };

  /** Inside the write transaction: re-run the rules against what is stored right now. */
  function commitDecision(
    engine: DemoEngine,
    input: CreateReservationInput,
    current: readonly Reservation[],
  ): Reservation {
    let prepared;
    try {
      prepared = engine.prepare(input, {
        seed: engine.seed,
        today: clock.today(),
        reservations: current,
      });
    } catch (error) {
      if (ServiceError.is(error) && error.code === 'NOT_AVAILABLE') {
        throw new ServiceError(
          'RESERVATION_CONFLICT',
          'Another reservation took the last unit while this one was being made',
          { details: error.details, cause: error },
        );
      }
      throw error;
    }
    return buildReservation(prepared, { id: newId(), createdAt: clock.now().toISOString() });
  }

  return {
    marketplace,
    reservations,
    events,
    experiments,
    storageKind: async () => (await store()).kind,
  };
}
