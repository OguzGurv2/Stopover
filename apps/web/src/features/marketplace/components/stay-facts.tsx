import {
  AMENITY_LABELS,
  type AmenityCode,
  type CancellationPolicy,
  type PropertyType,
} from '@stopover/contracts';
import {
  IconAccessible,
  IconBalcony,
  IconBolt,
  IconCup,
  IconDrop,
  IconDumbbell,
  IconFamily,
  IconLaptop,
  IconPan,
  IconParking,
  IconPaw,
  IconPool,
  IconRefund,
  IconShuttle,
  IconSnowflake,
  IconWasher,
  IconWifi,
  IconNoEntry,
  cx,
  type IconProps,
} from '@stopover/ui';
import type { ComponentType } from 'react';
import { formatDay, formatScore, plural, scoreLabel } from '@/lib/format';

export const AMENITY_ICONS: Readonly<Record<AmenityCode, ComponentType<IconProps>>> = {
  wifi: IconWifi,
  'air-conditioning': IconSnowflake,
  breakfast: IconCup,
  kitchen: IconPan,
  'washing-machine': IconWasher,
  workspace: IconLaptop,
  balcony: IconBalcony,
  parking: IconParking,
  'ev-charging': IconBolt,
  pool: IconPool,
  gym: IconDumbbell,
  spa: IconDrop,
  'family-rooms': IconFamily,
  'pet-friendly': IconPaw,
  'wheelchair-accessible': IconAccessible,
  'airport-shuttle': IconShuttle,
};

const PROPERTY_NOUN: Record<PropertyType, string> = {
  hotel: 'Hotel',
  apartment: 'Apartment',
  guesthouse: 'Guesthouse',
  hostel: 'Hostel',
};

/** "4-star hotel in Alfama, Lisbon" or "Apartment in Noord, Amsterdam". */
export function describeLocation(stay: {
  propertyType: PropertyType;
  starRating: number | null;
  neighbourhood: string;
  destinationName: string;
}): string {
  const noun = PROPERTY_NOUN[stay.propertyType];
  const kind = stay.starRating ? `${stay.starRating}-star ${noun.toLowerCase()}` : noun;
  return `${kind} in ${stay.neighbourhood}, ${stay.destinationName}`;
}

export function RatingSummary({
  ratingAverage,
  reviewCount,
  size = 'md',
  className,
}: {
  ratingAverage: number | null;
  reviewCount: number;
  size?: 'md' | 'lg';
  className?: string;
}) {
  if (ratingAverage === null || reviewCount === 0) {
    return <p className={cx('text-sm text-slate', className)}>No reviews yet</p>;
  }
  return (
    <p className={cx('flex items-center gap-2', className)}>
      <span
        className={cx(
          'tabular inline-flex items-center justify-center rounded-plate border-[1.5px] border-ink bg-paper font-display font-semibold text-ink',
          size === 'lg' ? 'h-9 min-w-11 px-1.5 text-2xl' : 'h-7 min-w-9 px-1 text-lg',
        )}
        aria-hidden="true"
      >
        {formatScore(ratingAverage)}
      </span>
      <span className={size === 'lg' ? 'text-base' : 'text-sm'}>
        <span className="sr-only">Rated {formatScore(ratingAverage)} out of 10: </span>
        <span className="font-medium text-ink">{scoreLabel(ratingAverage)}</span>{' '}
        <span className="text-slate">({plural(reviewCount, 'review')})</span>
      </span>
    </p>
  );
}

/** Up to `limit` amenities as icon + label, preferring the ones the guest filtered on. */
export function AmenityHighlights({
  amenities,
  prefer = [],
  limit = 4,
  className,
}: {
  amenities: readonly AmenityCode[];
  prefer?: readonly AmenityCode[];
  limit?: number;
  className?: string;
}) {
  const ordered = [
    ...amenities.filter((a) => prefer.includes(a)),
    ...amenities.filter((a) => !prefer.includes(a)),
  ].slice(0, limit);
  const rest = amenities.length - ordered.length;
  return (
    <ul className={cx('flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate', className)}>
      {ordered.map((code) => {
        const Icon = AMENITY_ICONS[code];
        return (
          <li key={code} className="inline-flex items-center gap-1">
            <Icon size={16} />
            {AMENITY_LABELS[code]}
          </li>
        );
      })}
      {rest > 0 ? <li className="text-slate">+{rest} more</li> : null}
    </ul>
  );
}

/** The cancellation terms in one line, with the exact last free day when dates are known. */
export function CancellationTerms({
  policy,
  freeUntil,
  emphasis = 'normal',
  className,
}: {
  policy: CancellationPolicy;
  /** Last free day for the chosen dates; omit when there are no dates. */
  freeUntil?: string | null;
  emphasis?: 'normal' | 'strong';
  className?: string;
}) {
  if (policy.type === 'non-refundable') {
    return (
      <p className={cx('flex items-start gap-1.5 text-sm text-caution', className)}>
        <IconNoEntry size={16} className="mt-0.5 shrink-0" />
        <span>
          <span className="font-medium">Non-refundable.</span>
          {emphasis === 'strong' ? ' Cancelling does not return any money.' : null}
        </span>
      </p>
    );
  }
  const days = policy.freeCancellationDaysBefore;
  return (
    <p className={cx('flex items-start gap-1.5 text-sm text-positive', className)}>
      <IconRefund size={16} className="mt-0.5 shrink-0" />
      <span>
        {freeUntil ? (
          <>
            <span className="font-medium">Free cancellation until {formatDay(freeUntil)}</span>
            {emphasis === 'strong' ? '. Full refund up to and including that day.' : null}
          </>
        ) : (
          <span className="font-medium">
            Free cancellation until {plural(days, 'day')} before check-in
          </span>
        )}
      </span>
    </p>
  );
}
