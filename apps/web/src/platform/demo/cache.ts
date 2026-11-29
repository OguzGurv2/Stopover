/**
 * BROWSER EMULATION of the read cache the local API will keep in Redis (Phase 5): search pages
 * and stay details, each with a TTL, and explicit invalidation when a reservation is made or
 * cancelled. It lives inside the demo backend, behind the platform's deadlines and fault
 * injection, so a cache hit or miss shows up in latency and in telemetry exactly where a
 * server-side cache would.
 *
 * Availability is never cached: it is what a reservation consumes, so it must be fresh.
 */
export interface CacheEntryMeta {
  ttlMs: number;
  /** Search pages with dates: a reservation overlapping these nights makes them stale. */
  stay?: { checkIn: string; checkOut: string };
}

export interface ReadCache {
  get(key: string): unknown;
  set(key: string, value: unknown, meta: CacheEntryMeta): void;
  /**
   * Drops every entry whose stay overlaps `[checkIn, checkOut)`: those search pages may now
   * show a room that is gone (after a reservation) or miss one that is free (after a
   * cancellation). Pages without dates and stay details do not depend on inventory.
   * Returns how many entries were dropped.
   */
  invalidateStay(stay: { checkIn: string; checkOut: string }): number;
  clear(): void;
  readonly size: number;
}

interface Entry {
  value: unknown;
  expiresAt: number;
  stay: CacheEntryMeta['stay'];
}

export function createReadCache({
  now = Date.now,
  capacity = 200,
}: { now?: () => number; capacity?: number } = {}): ReadCache {
  const entries = new Map<string, Entry>();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value, { ttlMs, stay }) {
      entries.delete(key); // re-insert so Map order is least recently written first
      entries.set(key, { value, expiresAt: now() + ttlMs, stay });
      while (entries.size > capacity) entries.delete(entries.keys().next().value!);
    },
    invalidateStay({ checkIn, checkOut }) {
      let dropped = 0;
      for (const [key, entry] of entries) {
        if (entry.stay && entry.stay.checkIn < checkOut && checkIn < entry.stay.checkOut) {
          entries.delete(key);
          dropped++;
        }
      }
      return dropped;
    },
    clear() {
      entries.clear();
    },
    get size() {
      return entries.size;
    },
  };
}

/** TTLs of the emulated cache. */
export const CACHE_TTL_MS = { searchStays: 60_000, getStay: 300_000 } as const;

/**
 * Each tab has its own demo backend, like separate server processes with a local cache in
 * front of a shared database (IndexedDB here). Invalidations are broadcast to the other tabs,
 * the way an API would publish them over Redis pub/sub to every instance's local cache.
 */
export const CACHE_CHANNEL = 'stopover-demo-cache';
