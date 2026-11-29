import { FAULT_SCENARIOS, type FaultScenario } from '@stopover/contracts';

/**
 * The failure scenarios switched on in this browser, read synchronously on every measured call.
 * Kept in localStorage (not IndexedDB) because it is tiny, synchronous, and other tabs hear
 * about changes through the `storage` event: switching an outage on in the dashboard affects
 * the marketplace open in another tab at once. This module is all that normal visitors load;
 * the injection logic itself is a separate chunk.
 */
export const FAULTS_STORAGE_KEY = 'stopover.faults';

const listeners = new Set<() => void>();
let raw: string | null | undefined;
let parsedFor: string | null = null;
let parsedActive: FaultScenario[] = [];
const NONE: FaultScenario[] = [];

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(FAULTS_STORAGE_KEY);
  } catch {
    return null; // storage blocked: no faults
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

function ensureListening(): void {
  if (raw !== undefined || typeof window === 'undefined') return;
  raw = readStorage();
  window.addEventListener('storage', (event) => {
    if (event.key !== FAULTS_STORAGE_KEY && event.key !== null) return;
    raw = readStorage();
    notify();
  });
}

/** The stored configuration, as written by `writeFaultsRaw`. Null on the server. */
export function faultsRaw(): string | null {
  ensureListening();
  return raw ?? null;
}

/** Scenario ids switched on in `value` (the stored JSON); memoised per string. */
export function activeScenarios(value: string | null = faultsRaw()): FaultScenario[] {
  if (value === null) return NONE;
  if (value === parsedFor) return parsedActive;
  let active: FaultScenario[] = [];
  try {
    const settings = (JSON.parse(value) as { settings?: Record<string, { enabled?: unknown }> })
      .settings;
    active = FAULT_SCENARIOS.filter((id) => settings?.[id]?.enabled === true);
  } catch {
    active = [];
  }
  parsedFor = value;
  parsedActive = active.length === 0 ? NONE : active;
  return parsedActive;
}

export function subscribeFaults(listener: () => void): () => void {
  ensureListening();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Stores the configuration (or removes it) and tells this tab; other tabs hear `storage`. */
export function writeFaultsRaw(value: string | null): void {
  ensureListening();
  try {
    if (value === null) window.localStorage.removeItem(FAULTS_STORAGE_KEY);
    else window.localStorage.setItem(FAULTS_STORAGE_KEY, value);
  } catch {
    // Storage blocked: the change still applies to this tab.
  }
  raw = value;
  notify();
}
