import { isUuid, randomUuid } from './ids';

/** localStorage key for the anonymous participant id. */
export const PARTICIPANT_STORAGE_KEY = 'stopover.participant-id';

let cached: string | null = null;

/**
 * The anonymous participant id: a random UUID kept in localStorage so reservations and
 * experiment assignment survive reloads. No personal data is attached to it.
 *
 * Storage can throw (disabled cookies, Safari private mode, sandboxed iframes) or hold junk; in
 * those cases the id lives in memory for this page load only.
 */
export function getParticipantId(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeLocalStorage(),
): string {
  if (cached) return cached;
  try {
    const stored = storage?.getItem(PARTICIPANT_STORAGE_KEY);
    if (stored && isUuid(stored)) {
      cached = stored;
      return stored;
    }
    const id = randomUuid();
    storage?.setItem(PARTICIPANT_STORAGE_KEY, id);
    cached = id;
    return id;
  } catch {
    cached = randomUuid();
    return cached;
  }
}

/** Test hook: forget the cached id. */
export function resetParticipantIdCache(): void {
  cached = null;
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}
