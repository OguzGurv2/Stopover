import { beforeEach, describe, expect, it } from 'vitest';
import { isUuid } from './ids';
import { getParticipantId, PARTICIPANT_STORAGE_KEY, resetParticipantIdCache } from './participant';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('getParticipantId', () => {
  beforeEach(() => resetParticipantIdCache());

  it('creates a random UUID once and keeps it in storage', () => {
    const storage = memoryStorage();
    const id = getParticipantId(storage);
    expect(isUuid(id)).toBe(true);
    expect(storage.data.get(PARTICIPANT_STORAGE_KEY)).toBe(id);
    resetParticipantIdCache();
    expect(getParticipantId(storage)).toBe(id);
  });

  it('replaces a value that is not a UUID', () => {
    const storage = memoryStorage({ [PARTICIPANT_STORAGE_KEY]: 'alice@example.com' });
    const id = getParticipantId(storage);
    expect(isUuid(id)).toBe(true);
    expect(id).not.toBe('alice@example.com');
  });

  it('falls back to an in-memory id when storage throws', () => {
    const throwing = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => undefined,
    };
    const id = getParticipantId(throwing);
    expect(isUuid(id)).toBe(true);
    expect(getParticipantId(throwing)).toBe(id);
  });
});
