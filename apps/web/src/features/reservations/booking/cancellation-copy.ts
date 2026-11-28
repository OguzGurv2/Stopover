import type { CancellationPolicy } from '@stopover/contracts';
import { formatLongDate, money } from '@/lib/format';

/** The cancellation terms as a full sentence, with the exact date and amount. */
export function cancellationExplanation(
  policy: CancellationPolicy,
  freeUntil: string | null,
  totalCents: number,
): string {
  if (policy.type === 'non-refundable' || freeUntil === null) {
    return `You can still cancel, but none of the ${money(totalCents)} is refunded.`;
  }
  return `Cancel on or before ${formatLongDate(freeUntil)} and the full ${money(totalCents)} is refunded. From the next day, cancelling refunds nothing.`;
}

/** What cancelling now would return, as one sentence for the confirmation dialog. */
export function refundSentence(refundCents: number, totalCents: number): string {
  return refundCents === totalCents
    ? `You get a full refund of ${money(refundCents)}.`
    : refundCents === 0
      ? `The free cancellation period is over, so none of the ${money(totalCents)} is refunded.`
      : `You get ${money(refundCents)} of ${money(totalCents)} back.`;
}
