'use client';

import {
  ServiceError,
  type ReliabilitySnapshot,
  type ReliabilitySnapshotQuery,
} from '@stopover/contracts';
import { DAY_MS } from '@stopover/domain';
import { useEffect, useState } from 'react';
import { isAbortError, useServices } from '@/platform';
import { DEMO_TIME_SCALE } from '../model';

export const SNAPSHOT_BUCKET_MS = 5_000;
const POLL_MS = 2_000;

export interface SnapshotState {
  snapshot: ReliabilitySnapshot | null;
  error: ServiceError | null;
}

/**
 * Reads a measured snapshot through the metrics contract and refreshes it every two seconds
 * while the tab is visible, so measurements from the marketplace in other tabs show up. The
 * span is the SLO window, compressed for browser measurements. The previous snapshot stays on
 * screen while the next one loads.
 */
export function useSnapshot(
  source: ReliabilitySnapshotQuery['source'],
  windowDays: number,
  active: boolean,
  refreshKey: number,
): SnapshotState {
  const services = useServices();
  const [state, setState] = useState<SnapshotState>({ snapshot: null, error: null });
  useEffect(() => {
    if (!active) return;
    let controller: AbortController | null = null;
    const span = (windowDays * DAY_MS) / (source === 'measured-browser' ? DEMO_TIME_SCALE : 1);
    const load = () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      const now = Date.now();
      services.metrics
        .getReliabilitySnapshot(
          { source, from: Math.max(0, now - span), to: now + 1, bucketMs: SNAPSHOT_BUCKET_MS },
          { signal: current.signal },
        )
        .then(
          (snapshot) => setState({ snapshot, error: null }),
          (error: unknown) => {
            if (isAbortError(error)) return;
            setState((s) => ({
              ...s,
              error: ServiceError.is(error)
                ? error
                : new ServiceError('INTERNAL', 'Measurements could not be read'),
            }));
          },
        );
    };
    load();
    const timer =
      source === 'measured-browser'
        ? setInterval(() => {
            if (document.visibilityState === 'visible') load();
          }, POLL_MS)
        : null;
    return () => {
      if (timer !== null) clearInterval(timer);
      controller?.abort();
    };
  }, [services, source, windowDays, active, refreshKey]);
  return state;
}
