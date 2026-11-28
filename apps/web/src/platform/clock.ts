import type { IsoDate } from '@stopover/contracts';
import { todayInTimeZone } from '@stopover/domain';

export interface Clock {
  now(): Date;
  /** Today's calendar date where the guest is (stay dates have no time zone). */
  today(): IsoDate;
}

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export const systemClock: Clock = {
  now: () => new Date(),
  today: () => todayInTimeZone(new Date(), localTimeZone()),
};

/** A clock frozen at one instant, for tests. */
export function fixedClock(iso: string, today: IsoDate): Clock {
  return { now: () => new Date(iso), today: () => today };
}
