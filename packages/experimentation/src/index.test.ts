import { describe, expect, it } from 'vitest';

describe('@stopover/experimentation (skeleton)', () => {
  it('loads and exports nothing yet (assignment, flags and stats arrive in Phase 3)', async () => {
    expect(Object.keys(await import('./index.js'))).toEqual([]);
  });
});
