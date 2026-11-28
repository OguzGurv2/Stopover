import { describe, expect, it } from 'vitest';
import { readAppConfig } from './config.js';

describe('readAppConfig', () => {
  it('defaults to the backend-free demo mode', () => {
    expect(readAppConfig({})).toEqual({ mode: 'demo', apiUrl: 'http://localhost:4000' });
  });

  it('accepts local mode and a custom API URL', () => {
    expect(
      readAppConfig({
        NEXT_PUBLIC_STOPOVER_MODE: 'local',
        NEXT_PUBLIC_API_URL: 'http://127.0.0.1:5000/',
      }),
    ).toEqual({
      mode: 'local',
      apiUrl: 'http://127.0.0.1:5000',
    });
  });

  it('falls back to demo for unknown modes', () => {
    expect(readAppConfig({ NEXT_PUBLIC_STOPOVER_MODE: 'production' }).mode).toBe('demo');
  });
});
