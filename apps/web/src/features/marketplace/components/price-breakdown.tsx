import type { PriceBreakdown as Price } from '@stopover/contracts';
import { cx } from '@stopover/ui';
import { formatDay, money, percentFromBps, plural } from '@/lib/format';

export interface PriceBreakdownProps {
  price: Price;
  /** List every night's rate (booking review) or just the subtotal (room list). */
  showNights?: boolean;
  className?: string;
  /** Heading level context: the caption is read as the table's name. */
  caption?: string;
}

/**
 * The full price, line by line, exactly as `priceStay()` computed it. Nothing here does
 * arithmetic: every number comes from the breakdown.
 */
export function PriceBreakdown({
  price,
  showNights = false,
  className,
  caption = 'Price breakdown',
}: PriceBreakdownProps) {
  return (
    <table className={cx('tabular w-full text-sm', className)}>
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {showNights ? (
          price.nights.map((night) => (
            <tr key={night.date}>
              <th scope="row" className="py-1 text-left font-normal text-slate">
                Night of {formatDay(night.date)}
              </th>
              <td className="py-1 text-right text-ink">{money(night.rateCents)}</td>
            </tr>
          ))
        ) : (
          <tr>
            <th scope="row" className="py-1 text-left font-normal text-slate">
              Room, {plural(price.nightCount, 'night')}
            </th>
            <td className="py-1 text-right text-ink">{money(price.roomSubtotalCents)}</td>
          </tr>
        )}
        {showNights ? (
          <tr className="border-t border-rule">
            <th scope="row" className="py-1 text-left font-normal text-slate">
              Room subtotal
            </th>
            <td className="py-1 text-right text-ink">{money(price.roomSubtotalCents)}</td>
          </tr>
        ) : null}
        <tr>
          <th scope="row" className="py-1 text-left font-normal text-slate">
            Cleaning fee
          </th>
          <td className="py-1 text-right text-ink">
            {price.cleaningFeeCents === 0 ? 'None' : money(price.cleaningFeeCents)}
          </td>
        </tr>
        <tr>
          <th scope="row" className="py-1 text-left font-normal text-slate">
            Taxes ({percentFromBps(price.taxRateBps)})
          </th>
          <td className="py-1 text-right text-ink">{money(price.taxesCents)}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr className="border-t-2 border-ink">
          <th scope="row" className="pt-2 text-left text-base font-bold text-ink">
            Total
          </th>
          <td className="display-tight pt-2 text-right text-2xl text-ink">
            {money(price.totalCents)}
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
