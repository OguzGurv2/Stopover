import { adoptFaultsRaw, FAULTS_STORAGE_KEY } from './state';

/**
 * Stores the configuration (or removes it) and tells this tab; other tabs hear the `storage`
 * event. Apart from `state.ts` because only the dashboard and the banner write.
 */
export function writeFaultsRaw(value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(FAULTS_STORAGE_KEY);
    else window.localStorage.setItem(FAULTS_STORAGE_KEY, value);
  } catch {
    // Storage blocked: the change still applies to this tab.
  }
  adoptFaultsRaw(value);
}
