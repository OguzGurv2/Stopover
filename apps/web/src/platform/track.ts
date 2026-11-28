'use client';

import type { EventSource, ProductEvent } from '@stopover/contracts';
import { useCallback } from 'react';
import { randomUuid } from './ids';
import { getParticipantId } from './participant';
import { usePlatform } from './platform-context';

/** An event as a feature describes it; ids, time, participant and source are filled in here. */
export type TrackableEvent = {
  [T in ProductEvent['type']]: {
    type: T;
    properties: Extract<ProductEvent, { type: T }>['properties'];
    experiment?: ProductEvent['experiment'];
  };
}[ProductEvent['type']];

/**
 * Records product events from real interactions. Fire-and-forget: tracking never blocks or
 * breaks the page, and a failure is only logged. Each event gets a fresh `eventId`, so a retried
 * delivery is deduplicated by the event store.
 */
export function useTrack(): (event: TrackableEvent) => void {
  const platform = usePlatform();
  return useCallback(
    (event: TrackableEvent) => {
      const source: EventSource = platform.mode === 'local' ? 'local-api' : 'demo-interaction';
      const full = {
        ...event,
        eventId: randomUuid(),
        participantId: getParticipantId(),
        occurredAt: new Date().toISOString(),
        source,
      } as ProductEvent;
      platform.services.events.track([full]).catch((error: unknown) => {
        if (process.env.NODE_ENV !== 'production') console.warn('Event not recorded', error);
      });
    },
    [platform],
  );
}
