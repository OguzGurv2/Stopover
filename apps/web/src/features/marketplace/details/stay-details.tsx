import { AMENITY_LABELS, type AccommodationDetail } from '@stopover/contracts';
import { IconChevronRight, IconClock } from '@stopover/ui';
import Link from 'next/link';
import { Suspense } from 'react';
import { percentFromBps, plural } from '@/lib/format';
import { routes } from '@/lib/routes';
import { AMENITY_ICONS, describeLocation, RatingSummary } from '../components/stay-facts';
import { StaticRoomList, StayAvailability } from './stay-availability';
import { StayGallery } from './stay-gallery';
import { StayReviews } from './stay-reviews';
import { TrackStayView } from './track-stay-view';

/** Everything the page needs except the reviews themselves (those load lazily). */
export type StayDetailsData = Omit<AccommodationDetail, 'reviews'>;

function cancellationSentence(policy: StayDetailsData['cancellationPolicy']): string {
  return policy.type === 'non-refundable'
    ? 'Non-refundable. Cancelling is possible, but no money is returned.'
    : `Free cancellation until ${plural(policy.freeCancellationDaysBefore, 'day')} before check-in, with a full refund. After that, no refund.`;
}

/**
 * The stay details page. Facts that never change (name, description, rooms, amenities, rules)
 * are pre-rendered at build time; availability and prices for the chosen dates, and the
 * reviews, are fetched in the browser.
 */
export function StayDetails({ stay }: { stay: StayDetailsData }) {
  const summary = { ...stay, destinationName: stay.destination.name };
  return (
    <article aria-labelledby="stay-name" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <nav aria-label="Breadcrumb" className="text-sm">
        <ol className="flex flex-wrap items-center gap-1 text-slate">
          <li>
            <Link
              href={routes.search()}
              className="text-canal underline-offset-4 hover:text-canal-strong hover:underline motion-safe:transition-colors"
            >
              Stays
            </Link>
          </li>
          <li aria-hidden="true">
            <IconChevronRight size={14} />
          </li>
          <li>
            <Link
              href={routes.search({ destination: stay.destination.name })}
              className="text-canal underline-offset-4 hover:text-canal-strong hover:underline motion-safe:transition-colors"
            >
              {stay.destination.name}
            </Link>
          </li>
          <li aria-hidden="true">
            <IconChevronRight size={14} />
          </li>
          <li aria-current="page" className="text-ink">
            {stay.name}
          </li>
        </ol>
      </nav>

      <header className="mt-4 grid gap-4 sm:mt-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          <h1 id="stay-name" className="display-tight text-4xl font-bold text-ink sm:text-5xl">
            {stay.name}
          </h1>
          <p className="mt-2 text-lg text-canal">{describeLocation(summary)}</p>
          <RatingSummary
            ratingAverage={stay.ratingAverage}
            reviewCount={stay.reviewCount}
            size="lg"
            className="mt-3"
          />
        </div>
        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <StayGallery stay={summary} />
        </div>
        <div className="rounded-panel border border-rule border-t-4 border-t-brand-sky bg-paper p-4 sm:p-5 lg:col-start-2 lg:row-start-2 lg:self-start">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm sm:gap-x-6">
            <dt className="flex items-center gap-1.5 text-slate">
              <IconClock size={16} />
              Check-in
            </dt>
            <dd className="text-ink">From {stay.checkInFrom}</dd>
            <dt className="flex items-center gap-1.5 text-slate">
              <IconClock size={16} />
              Check-out
            </dt>
            <dd className="text-ink">Until {stay.checkOutUntil}</dd>
            <dt className="text-slate">Cancellation</dt>
            <dd className="text-ink">{cancellationSentence(stay.cancellationPolicy)}</dd>
            <dt className="text-slate">Taxes</dt>
            <dd className="text-ink">
              {percentFromBps(stay.destination.taxRateBps)} on the room and cleaning fee, always
              included in the totals shown.
            </dd>
          </dl>
        </div>
      </header>

      <section aria-labelledby="rooms-heading" className="mt-8 border-t border-rule pt-6 sm:mt-10">
        <h2 id="rooms-heading" className="display-tight text-3xl text-ink">
          Rooms and prices
        </h2>
        <p className="mt-1 text-sm text-slate">
          Prices are for the whole stay and include the cleaning fee and taxes.
        </p>
        <div className="mt-4">
          <Suspense
            fallback={
              <>
                <noscript>
                  <p className="rounded-control border border-caution/30 bg-caution-tint px-3 py-2 text-sm text-ink">
                    Checking prices and reserving need JavaScript. The room details below are
                    complete.
                  </p>
                </noscript>
                <StaticRoomList
                  stay={summary}
                  accommodationId={stay.id}
                  roomTypes={stay.roomTypes}
                  cancellationPolicy={stay.cancellationPolicy}
                />
              </>
            }
          >
            <StayAvailability
              stay={summary}
              accommodationId={stay.id}
              cancellationPolicy={stay.cancellationPolicy}
              roomTypes={stay.roomTypes}
            />
          </Suspense>
        </div>
      </section>

      <div className="mt-8 grid gap-6 border-t border-rule pt-6 sm:mt-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-8">
        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="display-tight text-3xl text-ink">
            About this stay
          </h2>
          <p className="mt-3 max-w-[65ch] text-base text-ink">{stay.description}</p>
          <p className="mt-3 max-w-[65ch] text-base text-slate">
            {stay.destination.name}: {stay.destination.summary}
          </p>
        </section>
        <section
          aria-labelledby="amenities-heading"
          className="rounded-panel border border-rule bg-paper p-4 sm:p-5 lg:self-start"
        >
          <h2 id="amenities-heading" className="display-tight text-3xl text-ink">
            Amenities
          </h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm sm:gap-x-4">
            {stay.amenities.map((code) => {
              const Icon = AMENITY_ICONS[code];
              return (
                <li key={code} className="flex items-center gap-2 text-ink">
                  <Icon size={20} className="shrink-0 text-canal" />
                  {AMENITY_LABELS[code]}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section
        aria-labelledby="reviews-heading"
        className="mt-8 border-t border-rule pt-6 sm:mt-10"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="reviews-heading" className="display-tight text-3xl text-ink">
            Guest reviews
          </h2>
          <RatingSummary ratingAverage={stay.ratingAverage} reviewCount={stay.reviewCount} />
        </div>
        <div className="mt-4">
          <StayReviews accommodationId={stay.id} reviewCount={stay.reviewCount} />
        </div>
      </section>

      <TrackStayView accommodationId={stay.id} />
    </article>
  );
}
