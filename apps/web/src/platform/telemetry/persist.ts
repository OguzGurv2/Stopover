import { requestRecordSchema, type AppMode, type RequestRecord } from '@stopover/contracts';
import { openDB, type DBSchema } from 'idb';
import type { TelemetryStore } from './recorder';

export const TELEMETRY_DB_NAME = 'stopover-telemetry';
/** Records kept across page loads and tabs; the oldest are dropped beyond this. */
export const TELEMETRY_STORE_CAPACITY = 5_000;

interface TelemetryDb extends DBSchema {
  requests: { key: string; value: RequestRecord };
}

/**
 * IndexedDB persistence for browser telemetry, in its own database so its lifecycle (and its
 * "clear") never touches reservations or events. Record ids sort by start time, so the oldest
 * records are the first keys and trimming walks a cursor from the start.
 */
export async function openTelemetryStore(
  capacity = TELEMETRY_STORE_CAPACITY,
  mode: AppMode = 'demo',
): Promise<TelemetryStore> {
  const name = mode === 'local' ? `${TELEMETRY_DB_NAME}-local` : TELEMETRY_DB_NAME;
  const db = await openDB<TelemetryDb>(name, 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('requests')) {
        database.createObjectStore('requests', { keyPath: 'id' });
      }
    },
    blocking() {
      db.close();
    },
  });

  return {
    async add(records) {
      const tx = db.transaction('requests', 'readwrite');
      for (const record of records) void tx.store.put(record);
      const count = await tx.store.count();
      let excess = count - capacity;
      if (excess > 0) {
        let cursor = await tx.store.openCursor();
        while (cursor && excess > 0) {
          await cursor.delete();
          excess--;
          cursor = await cursor.continue();
        }
      }
      await tx.done;
    },
    async list() {
      const stored = await db.getAll('requests');
      // Storage is outside our control (other versions, manual edits): keep what parses.
      return stored.filter((r) => requestRecordSchema.safeParse(r).success);
    },
    async clear() {
      await db.clear('requests');
    },
  };
}
