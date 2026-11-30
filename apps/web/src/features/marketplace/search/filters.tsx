'use client';

import { AMENITIES, type AmenityCode, type SearchQuery } from '@stopover/contracts';
import { Button, CheckboxGroup, RadioGroup, RangeField } from '@stopover/ui';
import { useState } from 'react';
import { AMENITY_ICONS } from '../components/stay-facts';
import { useLocalCopy, type HistoryMode } from './use-search-query';

const RATING_OPTIONS = [
  { value: 'any', label: 'Any score' },
  { value: '9', label: '9+ Exceptional' },
  { value: '8', label: '8+ Excellent' },
  { value: '7', label: '7+ Very good' },
  { value: '6', label: '6+ Good' },
] as const;
type RatingValue = (typeof RATING_OPTIONS)[number]['value'];

const AMENITY_OPTIONS = AMENITIES.map((a) => ({
  value: a.code,
  label: a.label,
  icon: AMENITY_ICONS[a.code],
}));
const AMENITIES_SHOWN = 8;

export interface FiltersProps {
  query: SearchQuery;
  onApply?: (next: SearchQuery, mode?: HistoryMode) => void;
  id?: string;
}

function euros(cents: number | undefined): string {
  return cents === undefined ? '' : String(cents / 100);
}

export function priceRangeError(min: string, max: string): string | undefined {
  if (min !== '' && max !== '' && Number(min) > Number(max)) {
    return 'The maximum must be at least the minimum';
  }
  return undefined;
}

/** Total price, review score and amenities. Each change is applied to the URL immediately. */
export function Filters({ query, onApply, id }: FiltersProps) {
  const hasDates = query.checkIn !== undefined;
  const [price, setPrice] = useState({
    min: euros(query.minTotalCents),
    max: euros(query.maxTotalCents),
  });
  const [allAmenities, setAllAmenities] = useState(() =>
    query.amenities.some((code) => AMENITIES.findIndex((a) => a.code === code) >= AMENITIES_SHOWN),
  );
  const urlPrice = `${euros(query.minTotalCents)}|${euros(query.maxTotalCents)}`;
  const [seenPrice, setSeenPrice] = useState(urlPrice);
  if (seenPrice !== urlPrice) {
    setSeenPrice(urlPrice);
    setPrice({ min: euros(query.minTotalCents), max: euros(query.maxTotalCents) });
  }

  const urlRating =
    query.minRating === undefined ? 'any' : (String(query.minRating) as RatingValue);
  const [rating, setRating] = useLocalCopy<RatingValue>(urlRating, urlRating);
  const urlAmenities = query.amenities.join(',');
  const [amenities, setAmenities] = useLocalCopy<AmenityCode[]>(query.amenities, urlAmenities);

  const priceError = priceRangeError(price.min, price.max);
  const commitPrice = () => {
    if (!onApply || !hasDates || priceError) return;
    const next: SearchQuery = { ...query };
    delete next.minTotalCents;
    delete next.maxTotalCents;
    if (price.min !== '') next.minTotalCents = Number(price.min) * 100;
    if (price.max !== '') next.maxTotalCents = Number(price.max) * 100;
    onApply(next);
  };

  const active =
    (query.minTotalCents !== undefined ? 1 : 0) +
    (query.maxTotalCents !== undefined ? 1 : 0) +
    (query.minRating !== undefined ? 1 : 0) +
    query.amenities.length;

  const clearAll = () => {
    const next: SearchQuery = { ...query, amenities: [] };
    delete next.minTotalCents;
    delete next.maxTotalCents;
    delete next.minRating;
    onApply?.(next);
  };

  return (
    <section
      id={id}
      aria-labelledby="filters-heading"
      className="space-y-6 rounded-panel border border-rule bg-paper p-4 sm:p-5"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="filters-heading" className="display-tight text-2xl text-ink">
          Filters
        </h2>
        {active > 0 && onApply ? (
          <Button variant="quiet" size="sm" onClick={clearAll}>
            Clear all
          </Button>
        ) : null}
      </div>

      <RangeField
        legend="Total price for the stay"
        prefix="€"
        min={{ label: 'Minimum', value: price.min }}
        max={{ label: 'Maximum', value: price.max }}
        onChange={setPrice}
        onCommit={commitPrice}
        disabled={!hasDates || !onApply}
        hint={
          hasDates
            ? 'Whole euros, including taxes and fees.'
            : 'Add dates to filter by the total price of your stay.'
        }
        error={priceError}
      />

      <RadioGroup<RatingValue>
        legend="Review score"
        name="rating"
        options={RATING_OPTIONS}
        value={rating}
        disabled={!onApply}
        onChange={(value) => {
          setRating(value);
          const next: SearchQuery = { ...query };
          if (value === 'any') delete next.minRating;
          else next.minRating = Number(value);
          onApply?.(next);
        }}
      />

      <div>
        <CheckboxGroup<AmenityCode>
          legend="Amenities"
          name="amenities"
          options={allAmenities ? AMENITY_OPTIONS : AMENITY_OPTIONS.slice(0, AMENITIES_SHOWN)}
          value={amenities}
          disabled={!onApply}
          onChange={(next) => {
            setAmenities(next);
            onApply?.({ ...query, amenities: next });
          }}
        />
        {onApply ? (
          <Button
            variant="quiet"
            size="sm"
            className="mt-1 -ml-3"
            aria-expanded={allAmenities}
            onClick={() => setAllAmenities((v) => !v)}
          >
            {allAmenities ? 'Show fewer amenities' : `Show all ${AMENITY_OPTIONS.length} amenities`}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Recommended', needsDates: false },
  { value: 'price-asc', label: 'Lowest total price', needsDates: true },
  { value: 'price-desc', label: 'Highest total price', needsDates: true },
  { value: 'rating-desc', label: 'Review score', needsDates: false },
] as const;

export function sortOptions(hasDates: boolean) {
  return SORT_OPTIONS.map((o) => ({
    value: o.value,
    label: o.needsDates && !hasDates ? `${o.label} (add dates)` : o.label,
    disabled: o.needsDates && !hasDates,
  }));
}
