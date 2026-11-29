import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the static export in `out/`, served the way a static host
 * would serve it (see e2e/serve.mjs). Build first: `pnpm --filter @stopover/web build`.
 * Set NEXT_PUBLIC_BASE_PATH to the same value used for the build to test a GitHub Pages
 * style sub-path. Set PW_CHANNEL=chrome to use an installed Chrome instead of Playwright's.
 */
const port = Number(process.env.E2E_PORT ?? 4173);
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');
const channel = process.env.PW_CHANNEL === 'chrome' ? 'chrome' : undefined;

export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/local/**',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://127.0.0.1:${port}${basePath}/`,
    locale: 'en-GB',
    timezoneId: 'Europe/Amsterdam',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel } }],
  webServer: {
    command: `node e2e/serve.mjs ${port} out ${basePath}`,
    url: `http://127.0.0.1:${port}${basePath}/`,
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
