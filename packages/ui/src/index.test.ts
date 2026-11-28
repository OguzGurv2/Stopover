import { describe, expect, it } from 'vitest';

describe('@stopover/ui (skeleton)', () => {
  it('loads and exports nothing yet (components arrive with the Phase 2 design system)', async () => {
    expect(Object.keys(await import('./index.js'))).toEqual([]);
  });
});
