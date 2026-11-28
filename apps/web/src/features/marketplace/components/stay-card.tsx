import type { AmenityCode, SearchResultItem } from '@stopover/contracts';
import { buttonClassName, cx } from '@stopover/ui';
import Link from 'next/link';
import { money, plural } from '@/lib/format';
import { StayIllustration } from '../illustration/stay-illustration';
import {
  AmenityHighlights,
  CancellationTerms,
  describeLocation,
  RatingSummary,
} from './stay-facts';

/**
 * The two search-card designs compared by the search-card experiment. Both show the same true
 * facts; they differ only in hierarchy:
 * - `standard` (A): balanced card, total price in the side column, compact cancellation line;
 * - `total-first` (B): the total with its breakdown leads, cancellation terms are spelled out,
 *   and the action is a full-width primary button.
 */
export type StayCardVariant = 'standard' | 'total-first';

export interface StayCardProps {
  item: SearchResultItem;
  href: string;
  guests: number;
  /** Amenities the guest filtered on are listed first. */
  preferAmenities?: readonly AmenityCode[];
  variant?: StayCardVariant;
  /** Called when the guest opens the stay (e.g. to remember the result position). */
  onOpen?: () => void;
  /** For focus management after "Show more". */
  headingRef?: (element: HTMLHeadingElement | null) => void;
}

export function StayCard({
  item,
  href,
  guests,
  preferAmenities = [],
  variant = 'standard',
  onOpen,
  headingRef,
}: StayCardProps) {
  const { accommodation: stay, offer } = item;
  const headingId = `stay-${stay.id}-name`;
  const totalFirst = variant === 'total-first';

  return (
    <article
      aria-labelledby={headingId}
      data-variant={variant}
      className={cx(
        'group relative grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-panel border border-rule bg-paper p-3',
        'sm:grid-cols-[11rem_minmax(0,1fr)_11.5rem] sm:gap-x-5',
        'hover:border-control has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-canal',
      )}
    >
      <div className="aspect-square overflow-hidden rounded-control bg-mist sm:aspect-[4/3] sm:self-start">
        <StayIllustration stay={stay} className="block size-full" />
      </div>

      <div className="min-w-0">
        <h3
          ref={headingRef}
          tabIndex={-1}
          id={headingId}
          className="display-tight text-xl leading-6 text-ink focus:outline-none"
        >
          <Link
            href={href}
            onClick={onOpen}
            className="after:absolute after:inset-0 after:rounded-panel after:content-[''] hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:outline-none"
          >
            {stay.name}
          </Link>
        </h3>
        <p className="mt-0.5 text-sm text-slate">{describeLocation(stay)}</p>
        <RatingSummary
          ratingAverage={stay.ratingAverage}
          reviewCount={stay.reviewCount}
          className="mt-2"
        />
        <AmenityHighlights
          amenities={stay.amenities}
          prefer={preferAmenities}
          limit={totalFirst ? 3 : 4}
          className="mt-2 hidden sm:flex"
        />
        {totalFirst ? null : (
          <CancellationTerms
            policy={stay.cancellationPolicy}
            freeUntil={offer?.freeCancellationUntil}
            className="mt-2 hidden sm:flex"
          />
        )}
      </div>

      <div
        className={cx(
          'col-span-2 flex flex-col border-t border-rule pt-3 sm:col-span-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5',
          totalFirst ? 'gap-2' : 'gap-1',
        )}
      >
        {offer ? (
          totalFirst ? (
            <>
              <p className="text-sm font-medium text-ink">
                Total for {plural(offer.price.nightCount, 'night')}
              </p>
              <p className="display-tight tabular -mt-1 text-4xl text-ink">
                {money(offer.price.totalCents)}
              </p>
              <p className="text-sm text-slate">
                {money(offer.price.roomSubtotalCents)} room
                {offer.price.cleaningFeeCents > 0
                  ? `, ${money(offer.price.cleaningFeeCents)} cleaning`
                  : ''}
                , {money(offer.price.taxesCents)} taxes. Nothing added later.
              </p>
              <CancellationTerms
                policy={stay.cancellationPolicy}
                freeUntil={offer.freeCancellationUntil}
                emphasis="strong"
              />
              <span
                aria-hidden="true"
                className={cx(buttonClassName({ variant: 'primary', fullWidth: true }), 'mt-auto')}
              >
                Choose a room
              </span>
            </>
          ) : (
            <div className="flex items-end justify-between gap-3 sm:h-full sm:flex-col sm:items-end sm:text-right">
              <div>
                <p className="tabular">
                  <span className="display-tight text-3xl text-ink">
                    {money(offer.price.totalCents)}
                  </span>{' '}
                  <span className="text-sm text-slate">total</span>
                </p>
                <p className="text-sm text-slate">
                  {plural(offer.price.nightCount, 'night')}, {plural(guests, 'guest')}
                </p>
                <p className="text-xs text-slate">Includes taxes and fees</p>
              </div>
              <span
                aria-hidden="true"
                className={cx(buttonClassName({ variant: 'secondary', size: 'sm' }), 'sm:mt-auto')}
              >
                See rooms
              </span>
            </div>
          )
        ) : (
          <div className="flex items-end justify-between gap-3 sm:h-full sm:flex-col sm:items-end sm:text-right">
            <p className="text-sm text-slate">Add dates to see prices</p>
            <span
              aria-hidden="true"
              className={cx(
                buttonClassName({ variant: totalFirst ? 'primary' : 'secondary', size: 'sm' }),
                'sm:mt-auto',
              )}
            >
              See stay
            </span>
          </div>
        )}
        {totalFirst ? null : (
          <CancellationTerms
            policy={stay.cancellationPolicy}
            freeUntil={offer?.freeCancellationUntil}
            className="sm:hidden"
          />
        )}
      </div>
    </article>
  );
}
