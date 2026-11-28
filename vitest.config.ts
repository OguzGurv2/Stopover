import { fileURLToPath } from 'node:url';
import { defaultClientConditions, defaultServerConditions } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Tests run against workspace package *source* via the `@stopover/source` export condition,
 * so `pnpm test` needs no prior build (the same condition is set in tsconfig.base.json).
 */
const SOURCE_CONDITION = '@stopover/source';

export default defineConfig({
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION, ...defaultServerConditions] } },
  test: {
    projects: [
      { extends: true, test: { name: 'contracts', root: 'packages/contracts' } },
      { extends: true, test: { name: 'domain', root: 'packages/domain' } },
      { extends: true, test: { name: 'experimentation', root: 'packages/experimentation' } },
      {
        extends: true,
        test: {
          name: 'ui',
          root: 'packages/ui',
          environment: 'happy-dom',
          setupFiles: ['./test/setup.ts'],
        },
      },
      { extends: true, test: { name: 'fixtures', root: 'fixtures' } },
      { extends: true, test: { name: 'api', root: 'apps/api' } },
      {
        extends: true,
        resolve: { alias: { '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)) } },
        test: {
          name: 'web',
          root: 'apps/web',
          environment: 'happy-dom',
          setupFiles: ['./test/setup.ts'],
        },
      },
    ],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
