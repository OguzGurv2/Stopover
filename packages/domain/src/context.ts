import type { IsoDate } from '@stopover/contracts';

/** A reservation as far as inventory is concerned. Cancelled ones free their units. */
export interface ReservedStay {
  roomTypeId: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
  status: 'confirmed' | 'cancelled';
}

/**
 * Everything the domain needs from the outside world, passed in explicitly so every function
 * stays pure and testable: no clock reads, no storage access.
 */
export interface DomainContext {
  /** Seed for derived inventory and rates (`INVENTORY_SEED` from `@stopover/fixtures`). */
  seed: number;
  /** The current calendar date for date rules. */
  today: IsoDate;
  /** Reservations made in this app; they reduce derived inventory. */
  reservations?: readonly ReservedStay[];
}
