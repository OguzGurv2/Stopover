'use client';

import { MAX_GUESTS, SEARCH_PARAM, type IsoDate, type SearchQuery } from '@stopover/contracts';
import { addDays, BOOKING_HORIZON_DAYS, normalizeText, validateStayDates } from '@stopover/domain';
import {
  Button,
  Combobox,
  DateRangeField,
  IconPin,
  IconSearch,
  StepperField,
  type ComboboxOption,
  type DateRange,
} from '@stopover/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { formatNights, plural } from '@/lib/format';
import { withBasePath } from '@/lib/routes';
import { useLocalCopy, type HistoryMode } from './use-search-query';

export interface DestinationOption {
  id: string;
  name: string;
  country: string;
}

/** Destination text is applied this long after the last keystroke. */
export const DESTINATION_DEBOUNCE_MS = 400;

export interface SearchFormProps {
  query: SearchQuery;
  destinations: readonly DestinationOption[];
  /** Null while pre-rendering; date limits and validation need the visitor's date. */
  today: IsoDate | null;
  /** Omit to render the plain GET form used before JavaScript loads. */
  onApply?: (next: SearchQuery, mode?: HistoryMode) => void;
}

export function suggestDestinations(
  destinations: readonly DestinationOption[],
  text: string,
): ComboboxOption[] {
  const needle = normalizeText(text);
  return destinations
    .filter(
      (d) =>
        needle === '' ||
        normalizeText(d.name).includes(needle) ||
        normalizeText(d.country).includes(needle),
    )
    .map((d) => ({ value: d.id, label: d.name, description: d.country }));
}

/** Validates a date pair against the business rules; returns per-field messages. */
export function dateErrors(range: DateRange, today: IsoDate | null) {
  if (range.checkIn === '' && range.checkOut === '') return {};
  if (range.checkIn === '') return { checkIn: 'Choose a check-in date' };
  if (range.checkOut === '') return { checkOut: 'Choose a check-out date' };
  if (!today) return {};
  const errors: { checkIn?: string; checkOut?: string } = {};
  for (const issue of validateStayDates(range, { today })) errors[issue.field] ??= issue.message;
  return errors;
}

/**
 * Destination, dates and guests. A plain GET form underneath (it works before JavaScript
 * loads); with JavaScript each change is applied to the URL directly: dates and guests at once,
 * destination text after a short pause in typing.
 */
export function SearchForm({ query, destinations, today, onApply }: SearchFormProps) {
  const [destination, setDestination] = useState(query.destination);
  const [dates, setDates] = useState<DateRange>({
    checkIn: query.checkIn ?? '',
    checkOut: query.checkOut ?? '',
  });
  const [showDateErrors, setShowDateErrors] = useState(false);
  const [focused, setFocused] = useState(false);
  const [guests, setGuests] = useLocalCopy(query.guests, String(query.guests));
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow the URL when it changes from outside (back/forward, "Search all cities"), adjusting
  // state during render rather than in an effect. While the guest is typing, the input wins.
  const urlDates = `${query.checkIn ?? ''}|${query.checkOut ?? ''}`;
  const [seen, setSeen] = useState({ destination: query.destination, dates: urlDates });
  if (seen.destination !== query.destination || seen.dates !== urlDates) {
    setSeen({ destination: query.destination, dates: urlDates });
    if (seen.destination !== query.destination && !focused) setDestination(query.destination);
    if (seen.dates !== urlDates) {
      setDates({ checkIn: query.checkIn ?? '', checkOut: query.checkOut ?? '' });
    }
  }
  useEffect(() => () => clearTimeout(typing.current ?? undefined), []);

  const errors = dateErrors(dates, today);
  const visibleErrors = showDateErrors ? errors : {};

  const applyDestination = (text: string, mode: HistoryMode = 'push') => {
    clearTimeout(typing.current ?? undefined);
    onApply?.({ ...query, destination: text.trim() }, mode);
  };

  const onDestinationInput = (text: string) => {
    setDestination(text);
    clearTimeout(typing.current ?? undefined);
    typing.current = setTimeout(() => applyDestination(text), DESTINATION_DEBOUNCE_MS);
  };

  const applyDates = (range: DateRange) => {
    setDates(range);
    const problems = dateErrors(range, today);
    const complete = range.checkIn !== '' && range.checkOut !== '';
    const cleared = range.checkIn === '' && range.checkOut === '';
    setShowDateErrors(complete && Object.keys(problems).length > 0);
    if (cleared) {
      onApply?.({ ...withoutDates(query), destination: destination.trim() });
    } else if (complete && Object.keys(problems).length === 0) {
      onApply?.({
        ...query,
        destination: destination.trim(),
        checkIn: range.checkIn,
        checkOut: range.checkOut,
      });
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!onApply) return; // no JavaScript handler: let the browser submit the GET form
    event.preventDefault();
    clearTimeout(typing.current ?? undefined);
    if (Object.keys(errors).length > 0) {
      setShowDateErrors(true);
      return;
    }
    const hasDates = dates.checkIn !== '' && dates.checkOut !== '';
    const next: SearchQuery = hasDates
      ? { ...query, checkIn: dates.checkIn, checkOut: dates.checkOut }
      : withoutDates(query);
    onApply({ ...next, destination: destination.trim() });
  };

  const nights =
    query.checkIn && query.checkOut ? formatNights(query.checkIn, query.checkOut) : null;

  return (
    <form
      method="get"
      action={withBasePath('/')}
      onSubmit={onSubmit}
      role="search"
      aria-label="Search stays"
      className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_9.5rem] lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_9.5rem_auto] lg:items-start lg:gap-4"
    >
      <Combobox
        label="Destination"
        name={SEARCH_PARAM.destination}
        placeholder="City, area or stay name"
        inputValue={destination}
        onInputChange={onDestinationInput}
        options={suggestDestinations(destinations, destination)}
        onSelect={(option) => {
          setDestination(option.label);
          applyDestination(option.label);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        prefix={<IconPin size={18} />}
        describeCount={(n) => `${plural(n, 'destination')} suggested`}
      />
      <DateRangeField
        legend="Dates"
        hideLegend
        checkIn={dates.checkIn}
        checkOut={dates.checkOut}
        onChange={applyDates}
        min={today ?? undefined}
        max={today ? addDays(today, BOOKING_HORIZON_DAYS) : undefined}
        names={{ checkIn: SEARCH_PARAM.checkIn, checkOut: SEARCH_PARAM.checkOut }}
        errors={visibleErrors}
        hint={nights ? `${nights}, prices are for the whole stay` : undefined}
      />
      <StepperField
        label="Guests"
        name={SEARCH_PARAM.guests}
        value={guests}
        min={1}
        max={MAX_GUESTS}
        onValueChange={(next) => {
          setGuests(next);
          onApply?.({ ...query, destination: destination.trim(), guests: next }, 'push');
        }}
        decrementLabel="Remove a guest"
        incrementLabel="Add a guest"
        describeValue={(n) => plural(n, 'guest')}
      />
      <div className="md:col-span-3 lg:col-span-1 lg:pt-6">
        <Button type="submit" size="md" className="group w-full lg:w-auto lg:px-6">
          <IconSearch
            size={18}
            className="motion-safe:transition-transform motion-safe:group-hover:scale-110"
          />
          Search
        </Button>
      </div>
    </form>
  );
}

function withoutDates(query: SearchQuery): SearchQuery {
  const { checkIn: _in, checkOut: _out, minTotalCents: _min, maxTotalCents: _max, ...rest } = query;
  return {
    ...rest,
    sort: rest.sort === 'price-asc' || rest.sort === 'price-desc' ? 'recommended' : rest.sort,
  };
}
