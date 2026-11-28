import { APP_MODES, type AppMode } from '@stopover/contracts';

/**
 * Build-time configuration from NEXT_PUBLIC_* variables (inlined by Next at build time).
 * Unknown values fall back to the safe default: the backend-free demo.
 */
export interface AppConfig {
  mode: AppMode;
  apiUrl: string;
}

export function readAppConfig(
  env: Readonly<Record<string, string | undefined>> = {
    NEXT_PUBLIC_STOPOVER_MODE: process.env.NEXT_PUBLIC_STOPOVER_MODE,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  },
): AppConfig {
  const rawMode = env.NEXT_PUBLIC_STOPOVER_MODE?.trim();
  const mode = APP_MODES.find((m) => m === rawMode) ?? 'demo';
  const apiUrl = env.NEXT_PUBLIC_API_URL?.trim() || 'http://localhost:4000';
  return { mode, apiUrl: apiUrl.replace(/\/+$/, '') };
}
