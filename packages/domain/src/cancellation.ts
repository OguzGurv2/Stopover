import type { CancellationPolicy, IsoDate, Reservation } from '@stopover/contracts';
import { addDays } from './dates.js';

/** Last date (inclusive) a cancellation is free, or null when the rate is non-refundable. */
export function freeCancellationUntil(
  policy: CancellationPolicy,
  checkIn: IsoDate,
): IsoDate | null {
  return policy.type === 'free-cancellation'
    ? addDays(checkIn, -policy.freeCancellationDaysBefore)
    : null;
}

/** Full refund inside the free-cancellation window, nothing after it. No partial refunds. */
export function computeRefundCents(
  reservation: Pick<Reservation, 'cancellationPolicy' | 'checkIn' | 'price'>,
  today: IsoDate,
): number {
  const deadline = freeCancellationUntil(reservation.cancellationPolicy, reservation.checkIn);
  return deadline !== null && today <= deadline ? reservation.price.totalCents : 0;
}
