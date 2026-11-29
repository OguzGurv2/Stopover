import {
  ServiceError,
  type EventListQuery,
  type ExperimentStatusInfo,
  type ProductEvent,
  type Reservation,
  type TrackResult,
} from '@stopover/contracts';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

/** What the demo keeps about an idempotency key: the payload it was first used with. */
export interface IdempotencyRecord {
  key: string;
  /** `reservationFingerprint()` of the first successful request. */
  fingerprint: string;
  reservationId: string;
  createdAt: string;
}

export interface CommitReservationArgs {
  key: string;
  fingerprint: string;
  /**
   * Called inside the write transaction with every stored reservation. Returns the reservation
   * to store, or throws (e.g. RESERVATION_CONFLICT) to write nothing.
   */
  decide: (current: readonly Reservation[]) => Reservation;
}

export interface CommitResult {
  reservation: Reservation;
  /** True when the key had already been used with the same payload. */
  replayed: boolean;
}

/**
 * Browser persistence for the demo: reservations, idempotency keys and product events.
 *
 * This is an emulation for one browser profile. IndexedDB serialises overlapping read-write
 * transactions, which makes check-and-write atomic across tabs of the same profile, but there is
 * no server, no isolation between users and no durability promise. The real guarantees (row
 * locks, constraints, a unique idempotency table) live in the local API.
 */
export interface DemoStore {
  readonly kind: 'indexeddb' | 'memory';
  listReservations(): Promise<Reservation[]>;
  findIdempotencyRecord(key: string): Promise<IdempotencyRecord | undefined>;
  /** Atomically: re-check the key, read reservations, decide, write reservation and key. */
  commitReservation(args: CommitReservationArgs): Promise<CommitResult>;
  /** Atomic read-modify-write of one reservation; `undefined` when it does not exist. */
  updateReservation(
    id: string,
    update: (reservation: Reservation) => Reservation,
  ): Promise<Reservation | undefined>;
  /** Stores events not seen before; duplicates (same `eventId`) are counted, not stored. */
  addEvents(events: readonly ProductEvent[]): Promise<TrackResult>;
  listEvents(query: EventListQuery): Promise<ProductEvent[]>;
  /**
   * Experiment start/stop overrides made in this browser. The definitions themselves come from
   * the static config; only status and its timestamps are stored.
   */
  listExperimentStatuses(): Promise<ExperimentStatusInfo[]>;
  putExperimentStatus(status: ExperimentStatusInfo): Promise<void>;
}

function keyReused(key: string): ServiceError {
  return new ServiceError(
    'IDEMPOTENCY_KEY_REUSED',
    'This idempotency key was already used for a different reservation request',
    { details: { idempotencyKey: key } },
  );
}

/** Oldest first, ties by id, then filtered and limited as the contract describes. */
export function selectEvents(
  events: readonly ProductEvent[],
  query: EventListQuery,
): ProductEvent[] {
  const types = query.types ? new Set(query.types) : null;
  const selected = events
    .filter(
      (e) =>
        (query.source === undefined || e.source === query.source) &&
        (types === null || types.has(e.type)) &&
        (query.participantId === undefined || e.participantId === query.participantId) &&
        (query.experimentKey === undefined || e.experiment?.experimentKey === query.experimentKey),
    )
    .sort((a, b) =>
      a.occurredAt === b.occurredAt
        ? a.eventId.localeCompare(b.eventId)
        : a.occurredAt < b.occurredAt
          ? -1
          : 1,
    );
  return query.limit === undefined ? selected : selected.slice(0, query.limit);
}

// ---------------------------------------------------------------------------------------------
// In-memory store: used when IndexedDB is unavailable and in tests. Single-threaded JavaScript
// makes each method atomic as long as it does not await in the middle, which none of them do.
// ---------------------------------------------------------------------------------------------

/** Runs `fn` synchronously and turns its result or exception into a promise. */
function settle<T>(fn: () => T): Promise<T> {
  return new Promise((resolve) => resolve(fn()));
}

export function createMemoryStore(): DemoStore {
  const reservations = new Map<string, Reservation>();
  const keys = new Map<string, IdempotencyRecord>();
  const events = new Map<string, ProductEvent>();
  const statuses = new Map<string, ExperimentStatusInfo>();
  return {
    kind: 'memory',
    listReservations: () => Promise.resolve([...reservations.values()]),
    findIdempotencyRecord: (key) => Promise.resolve(keys.get(key)),
    commitReservation: ({ key, fingerprint, decide }) =>
      settle(() => {
        const existing = keys.get(key);
        if (existing) {
          if (existing.fingerprint !== fingerprint) throw keyReused(key);
          const stored = reservations.get(existing.reservationId);
          if (stored) return { reservation: stored, replayed: true };
        }
        const reservation = decide([...reservations.values()]);
        reservations.set(reservation.id, reservation);
        keys.set(key, {
          key,
          fingerprint,
          reservationId: reservation.id,
          createdAt: reservation.createdAt,
        });
        return { reservation, replayed: false };
      }),
    updateReservation: (id, update) =>
      settle(() => {
        const current = reservations.get(id);
        if (!current) return undefined;
        const next = update(current);
        reservations.set(id, next);
        return next;
      }),
    addEvents: (batch) => {
      let accepted = 0;
      let duplicates = 0;
      for (const event of batch) {
        if (events.has(event.eventId)) duplicates++;
        else {
          events.set(event.eventId, event);
          accepted++;
        }
      }
      return Promise.resolve({ accepted, duplicates });
    },
    listEvents: (query) => Promise.resolve(selectEvents([...events.values()], query)),
    listExperimentStatuses: () => Promise.resolve([...statuses.values()]),
    putExperimentStatus: (status) => {
      statuses.set(status.key, status);
      return Promise.resolve();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// IndexedDB store
// ---------------------------------------------------------------------------------------------

export const DEMO_DB_NAME = 'stopover-demo';
/** 1: reservations, idempotency keys, events. 2: experiment status overrides. */
const DEMO_DB_VERSION = 2;

interface DemoDbSchema extends DBSchema {
  reservations: { key: string; value: Reservation; indexes: { participantId: string } };
  idempotencyKeys: { key: string; value: IdempotencyRecord };
  events: { key: string; value: ProductEvent; indexes: { occurredAt: string } };
  experimentStatus: { key: string; value: ExperimentStatusInfo };
}

type DemoDb = IDBPDatabase<DemoDbSchema>;

export async function openIndexedDbStore(): Promise<DemoStore> {
  const db: DemoDb = await openDB<DemoDbSchema>(DEMO_DB_NAME, DEMO_DB_VERSION, {
    // Create whatever is missing, so a database at any earlier version (or an empty one) ends up
    // complete and keeps the data it already holds.
    upgrade(database) {
      const has = (name: 'reservations' | 'idempotencyKeys' | 'events' | 'experimentStatus') =>
        database.objectStoreNames.contains(name);
      if (!has('reservations')) {
        database
          .createObjectStore('reservations', { keyPath: 'id' })
          .createIndex('participantId', 'participantId');
      }
      if (!has('idempotencyKeys'))
        database.createObjectStore('idempotencyKeys', { keyPath: 'key' });
      if (!has('events')) {
        database
          .createObjectStore('events', { keyPath: 'eventId' })
          .createIndex('occurredAt', 'occurredAt');
      }
      if (!has('experimentStatus'))
        database.createObjectStore('experimentStatus', { keyPath: 'key' });
    },
    // Another tab upgraded the schema: close so it can proceed; this tab reloads its store lazily.
    blocking() {
      db.close();
    },
  });

  return {
    kind: 'indexeddb',
    listReservations: () => db.getAll('reservations'),
    findIdempotencyRecord: (key) => db.get('idempotencyKeys', key),

    async commitReservation({ key, fingerprint, decide }) {
      const tx = db.transaction(['reservations', 'idempotencyKeys'], 'readwrite');
      try {
        const keys = tx.objectStore('idempotencyKeys');
        const reservations = tx.objectStore('reservations');
        const existing = await keys.get(key);
        if (existing) {
          if (existing.fingerprint !== fingerprint) throw keyReused(key);
          const stored = await reservations.get(existing.reservationId);
          if (stored) {
            await tx.done;
            return { reservation: stored, replayed: true };
          }
        }
        // `decide` is synchronous, so the transaction cannot auto-commit underneath it.
        const reservation = decide(await reservations.getAll());
        await Promise.all([
          reservations.put(reservation),
          keys.put({
            key,
            fingerprint,
            reservationId: reservation.id,
            createdAt: reservation.createdAt,
          }),
          tx.done,
        ]);
        return { reservation, replayed: false };
      } catch (error) {
        abortQuietly(tx);
        throw error;
      }
    },

    async updateReservation(id, update) {
      const tx = db.transaction('reservations', 'readwrite');
      try {
        const current = await tx.store.get(id);
        if (!current) {
          await tx.done;
          return undefined;
        }
        const next = update(current);
        await Promise.all([tx.store.put(next), tx.done]);
        return next;
      } catch (error) {
        abortQuietly(tx);
        throw error;
      }
    },

    async addEvents(batch) {
      const tx = db.transaction('events', 'readwrite');
      let accepted = 0;
      let duplicates = 0;
      for (const event of batch) {
        if ((await tx.store.getKey(event.eventId)) !== undefined) duplicates++;
        else {
          await tx.store.put(event);
          accepted++;
        }
      }
      await tx.done;
      return { accepted, duplicates };
    },

    async listEvents(query) {
      return selectEvents(await db.getAll('events'), query);
    },

    listExperimentStatuses: () => db.getAll('experimentStatus'),
    async putExperimentStatus(status) {
      await db.put('experimentStatus', status);
    },
  };
}

function abortQuietly(tx: { abort(): void; done: Promise<void> }): void {
  tx.done.catch(() => undefined);
  try {
    tx.abort();
  } catch {
    // Already finished or aborted.
  }
}

/**
 * Opens IndexedDB, or falls back to memory when it is missing or refuses to open (some private
 * browsing modes, disabled storage, sandboxed frames). The fallback keeps the demo usable; the
 * UI says reservations will not survive a reload.
 */
export async function openDemoStore(): Promise<DemoStore> {
  if (typeof indexedDB === 'undefined') return createMemoryStore();
  try {
    return await openIndexedDbStore();
  } catch {
    return createMemoryStore();
  }
}
