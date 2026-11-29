import type { SearchResultPage } from '@stopover/contracts';

/**
 * The last first page this browser tab received for each search, for the stale-result fallback:
 * when live search fails for a system reason, the page shows these, labelled with their age,
 * instead of an error. In memory, mirrored to sessionStorage so a reload in the same tab keeps
 * them. A few entries only; each is one page of results.
 */
const STORAGE_KEY = 'stopover.last-search-results';
const CAPACITY = 8;

export interface LastGoodPage {
  page: SearchResultPage;
  /** Epoch ms when it was received. */
  receivedAt: number;
}

let memory: Map<string, LastGoodPage> | null = null;

function load(): Map<string, LastGoodPage> {
  if (memory) return memory;
  memory = new Map();
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      for (const [key, value] of JSON.parse(raw) as [string, LastGoodPage][]) {
        if (Array.isArray(value?.page?.items) && typeof value.receivedAt === 'number') {
          memory.set(key, value);
        }
      }
    }
  } catch {
    // Storage blocked or junk: start empty.
  }
  return memory;
}

export function rememberPage(key: string, page: SearchResultPage, receivedAt = Date.now()): void {
  const pages = load();
  pages.delete(key);
  pages.set(key, { page, receivedAt });
  while (pages.size > CAPACITY) pages.delete(pages.keys().next().value!);
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...pages]));
  } catch {
    // Quota or blocked storage: memory still works for this page load.
  }
}

export function lastGoodPage(key: string): LastGoodPage | undefined {
  return load().get(key);
}

/** Test hook. */
export function forgetPages(): void {
  memory = null;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
