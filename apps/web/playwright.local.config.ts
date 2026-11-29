import { defineConfig } from '@playwright/test';
import demoConfig from './playwright.config';

// Build out/ with NEXT_PUBLIC_STOPOVER_MODE=local and start the seeded API before running.
const port = Number(process.env.E2E_LOCAL_PORT ?? 4174);
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');
const baseURL = `http://127.0.0.1:${port}${basePath}/`;

export default defineConfig({
  ...demoConfig,
  testDir: './e2e/local',
  testIgnore: [],
  outputDir: './e2e/local/test-results',
  use: { ...demoConfig.use, baseURL },
  webServer: {
    command: `node e2e/serve.mjs ${port} out ${basePath}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
