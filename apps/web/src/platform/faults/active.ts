'use client';

import type { FaultScenario } from '@stopover/contracts';
import { useSyncExternalStore } from 'react';
import { activeScenarios, subscribeFaults } from './state';

const NONE: FaultScenario[] = [];

/**
 * Scenarios switched on in this browser; updates when any tab changes them. In a module of its
 * own because every page uses it (the banner gate) and nothing else from fault injection.
 */
export function useActiveFaults(): FaultScenario[] {
  return useSyncExternalStore(
    subscribeFaults,
    () => activeScenarios(),
    () => NONE,
  );
}
