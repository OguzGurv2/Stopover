'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { allOff, parseFaultConfig, serialiseFaultConfig, type FaultConfig } from './config';
import { faultsRaw, subscribeFaults } from './state';
import { writeFaultsRaw } from './write';

/** The full configuration, for the dashboard's controls. */
export function useFaultConfig(): FaultConfig {
  const raw = useSyncExternalStore(subscribeFaults, faultsRaw, () => null);
  return useMemo(() => parseFaultConfig(raw), [raw]);
}

export function saveFaultConfig(config: FaultConfig): void {
  writeFaultsRaw(serialiseFaultConfig(config));
}

/** Switches every scenario off, keeping their settings for next time. */
export function turnOffFaults(): void {
  const config = parseFaultConfig(faultsRaw());
  saveFaultConfig({ ...config, settings: allOff(config.settings) });
}
