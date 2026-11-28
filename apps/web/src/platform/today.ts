'use client';

import type { IsoDate } from '@stopover/contracts';
import { useSyncExternalStore } from 'react';
import { systemClock } from './clock';

const noop = () => () => undefined;

/**
 * Today's date where the guest is, or `null` while pre-rendering (the build machine's date
 * means nothing to the visitor). Components render date limits once this is known.
 */
export function useToday(): IsoDate | null {
  return useSyncExternalStore(
    noop,
    () => systemClock.today(),
    () => null,
  );
}
