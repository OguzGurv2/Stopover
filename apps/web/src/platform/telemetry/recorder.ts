import type { AppMode, RequestRecord } from '@stopover/contracts';

/** Where records are kept between page loads (IndexedDB), loaded lazily on the first flush. */
export interface TelemetryStore {
  add(records: readonly RequestRecord[]): Promise<void>;
  /** Oldest first, every tab of this browser profile. */
  list(): Promise<RequestRecord[]>;
  clear(): Promise<void>;
}

export interface TelemetryRecorder {
  /** Synchronous and cheap: pushes into the memory ring and schedules a flush. */
  record(record: RequestRecord): void;
  /** Writes pending records to the store now. Never rejects. */
  flush(): Promise<void>;
  /**
   * Everything this browser kept, oldest first: the store (all tabs) plus anything not flushed
   * yet; the memory ring alone when the store is unavailable.
   */
  list(): Promise<RequestRecord[]>;
  clear(): Promise<void>;
}

export interface TelemetryRecorderOptions {
  mode?: AppMode;
  /** Records kept in memory. */
  capacity?: number;
  flushDelayMs?: number;
  /** null: memory only (tests, or no IndexedDB). */
  openStore?: (() => Promise<TelemetryStore>) | null;
}

export const TELEMETRY_MEMORY_CAPACITY = 2_000;

/**
 * Browser telemetry for the reliability dashboard (`source: 'measured-browser'`). Recording is
 * a push onto an array; IndexedDB writes are batched a second later, off the request path, and
 * the persistence code (with `idb`) is only downloaded when the first batch is written.
 */
export function createTelemetryRecorder({
  mode = 'demo',
  capacity = TELEMETRY_MEMORY_CAPACITY,
  flushDelayMs = 1_000,
  openStore = defaultOpenStore(mode),
}: TelemetryRecorderOptions = {}): TelemetryRecorder {
  let ring: RequestRecord[] = [];
  let pending: RequestRecord[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let store: Promise<TelemetryStore | null> | null = null;
  let writing: Promise<void> = Promise.resolve();

  const getStore = () =>
    (store ??= openStore
      ? openStore().catch(() => null) // no IndexedDB: memory only
      : Promise.resolve(null));

  const flush = (): Promise<void> => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const batch = pending;
    pending = [];
    if (batch.length === 0) return writing;
    writing = writing
      .then(async () => {
        const target = await getStore();
        await target?.add(batch);
      })
      .catch(() => undefined); // telemetry never breaks the page
    return writing;
  };

  if (typeof document !== 'undefined' && openStore) {
    // Keep what was measured when the tab goes to the background or closes (closing a tab
    // makes it hidden first).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flush();
    });
  }

  return {
    record(record) {
      ring.push(record);
      // Trim in chunks so the cost stays constant per record.
      if (ring.length > capacity * 1.25) ring = ring.slice(-capacity);
      if (!openStore) return;
      pending.push(record);
      timer ??= setTimeout(() => void flush(), flushDelayMs);
    },
    flush,
    async list() {
      await flush();
      const target = await getStore();
      if (!target) return ring.slice(-capacity);
      try {
        return await target.list();
      } catch {
        return ring.slice(-capacity);
      }
    },
    async clear() {
      ring = [];
      pending = [];
      await writing;
      const target = await getStore();
      await target?.clear().catch(() => undefined);
    },
  };
}

function defaultOpenStore(mode: AppMode): (() => Promise<TelemetryStore>) | null {
  if (typeof indexedDB === 'undefined') return null;
  return () => import('./persist').then((module) => module.openTelemetryStore(undefined, mode));
}
