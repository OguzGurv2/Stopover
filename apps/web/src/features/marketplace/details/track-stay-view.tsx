'use client';

import { useEffect, useRef } from 'react';
import { useTrack } from '@/platform';
import { takeResultPosition } from '../result-position';

/** Records one `stay_viewed` event per page view, with the result rank if the guest came from search. */
export function TrackStayView({ accommodationId }: { accommodationId: string }) {
  const track = useTrack();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current === accommodationId) return;
    sent.current = accommodationId;
    track({
      type: 'stay_viewed',
      properties: { accommodationId, resultPosition: takeResultPosition(accommodationId) },
    });
  }, [accommodationId, track]);
  return null;
}
