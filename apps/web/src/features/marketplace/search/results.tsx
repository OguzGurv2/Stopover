'use client';

import type { SearchQuery, SearchResultItem, ServiceError } from '@stopover/contracts';
import { normalizeText } from '@stopover/domain';
import { Button, cx, IconCalendar, InlineMessage, SelectField, Skeleton } from '@stopover/ui';
import { useEffect, useRef, type ReactNode } from 'react';
import { formatNights, formatStayDates, plural } from '@/lib/format';
import { routes } from '@/lib/routes';
import { StayCard, type StayCardVariant } from '../components/stay-card';
import { sortOptions } from './filters';
import type { DestinationOption } from './search-form';
import { useLocalCopy, type HistoryMode } from './use-search-query';

export interface ResultsProps {
  query: SearchQuery;
  destinations: readonly DestinationOption[];
  status: 'loading' | 'ready' | 'error';
  items: readonly SearchResultItem[];
  total: number;
  hasMore: boolean;
  /** Items belong to a previous query while a new one loads. */
  stale?: boolean;
  /** Live search is failing and these are earlier results for the same query. */
  fallback?: { receivedAt: number; ageMs: number } | null;
  error?: ServiceError | null;
  loadingMore?: boolean;
  moreError?: ServiceError | null;
  variant?: StayCardVariant;
  onApply?: (next: SearchQuery, mode?: HistoryMode) => void;
  onRetry?: () => void;
  /** Resolves to the number of items appended. */
  onLoadMore?: () => Promise<number>;
  onOpenResult?: (accommodationId: string, position: number) => void;
  onChooseDates?: () => void;
  filtersToggle?: ReactNode;
  /**
   * Called after a list of at least one card in `variant` is on screen: the moment the
   * participant has actually seen the design (the experiment's exposure). Not called for loading,
   * empty or error states, where no card is shown.
   */
  onCardsShown?: () => void;
}

export function resultsHeading(
  total: number,
  query: SearchQuery,
  destinations: readonly DestinationOption[],
): string {
  const stays = plural(total, 'stay');
  const text = query.destination.trim();
  if (text === '') return `${stays} in ${plural(destinations.length, 'city', 'cities')}`;
  const city = destinations.find((d) => normalizeText(d.name) === normalizeText(text));
  return city ? `${stays} in ${city.name}` : `${stays} matching “${text}”`;
}

/** "less than a minute ago", "1 minute ago", "12 minutes ago", "2 hours ago". */
export function formatAge(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'less than a minute ago';
  if (minutes < 90) return `${plural(minutes, 'minute')} ago`;
  return `${plural(Math.round(minutes / 60), 'hour')} ago`;
}

export function searchSummary(query: SearchQuery): string {
  const guests = plural(query.guests, 'guest');
  if (query.checkIn && query.checkOut) {
    return `${formatStayDates(query.checkIn, query.checkOut)}, ${formatNights(query.checkIn, query.checkOut)}, ${guests}`;
  }
  return `Any dates, ${guests}`;
}

function ResultSkeleton() {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 overflow-hidden rounded-panel border border-rule bg-paper p-3 sm:grid-cols-[11rem_minmax(0,1fr)_11.5rem] sm:gap-5">
      <Skeleton className="aspect-square sm:-my-3 sm:-ml-3 sm:aspect-auto sm:min-h-44 sm:rounded-none" />
      <div className="space-y-2 pt-1">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-6 w-1/3" />
      </div>
      <div className="col-span-2 space-y-2 sm:col-span-1">
        <Skeleton className="h-8 w-24 sm:ml-auto" />
        <Skeleton className="h-4 w-28 sm:ml-auto" />
      </div>
    </div>
  );
}

export function Results({
  query,
  destinations,
  status,
  items,
  total,
  hasMore,
  stale = false,
  fallback = null,
  error,
  loadingMore = false,
  moreError,
  variant = 'standard',
  onApply,
  onRetry,
  onLoadMore,
  onOpenResult,
  onChooseDates,
  filtersToggle,
  onCardsShown,
}: ResultsProps) {
  const headings = useRef<(HTMLHeadingElement | null)[]>([]);
  const [sort, setSort] = useLocalCopy(query.sort, query.sort);
  const hasDates = query.checkIn !== undefined && query.checkOut !== undefined;
  const firstLoad = status === 'loading' && (items.length === 0 || stale);
  const refreshing = status === 'loading' && !firstLoad;
  const showList = status !== 'error' && !(status === 'loading' && items.length === 0);
  const cardsShown = showList && !firstLoad && items.length > 0;

  useEffect(() => {
    if (cardsShown) onCardsShown?.();
  }, [cardsShown, variant, onCardsShown]);

  // Keyboard and screen reader users continue from the first new result. The appended cards are
  // committed in a later task than the one that resolves `onLoadMore`, so focus moves in an effect
  // after that commit; an animation frame could fire before it and find no heading yet.
  const focusAfterAppend = useRef<number | null>(null);
  useEffect(() => {
    const index = focusAfterAppend.current;
    const heading = index === null ? null : headings.current[index];
    if (heading) {
      focusAfterAppend.current = null;
      heading.focus();
    }
  }, [items.length]);

  const loadMore = async () => {
    if (!onLoadMore) return;
    const before = items.length;
    const added = await onLoadMore();
    if (added === 0) return;
    const heading = headings.current[before];
    if (heading) heading.focus();
    else focusAfterAppend.current = before;
  };

  const stayHref = (id: string) =>
    routes.stay(id, { checkIn: query.checkIn, checkOut: query.checkOut, guests: query.guests });

  return (
    <section aria-labelledby="results-heading" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule pb-4">
        <div className="min-w-0">
          <h2 id="results-heading" className="display-tight text-3xl text-ink">
            {status === 'ready' || refreshing
              ? resultsHeading(total, query, destinations)
              : 'Stays'}
          </h2>
          <p className="mt-1 text-sm text-slate">{searchSummary(query)}</p>
        </div>
        <div className="flex w-full items-end gap-3 sm:w-auto">
          {filtersToggle}
          <SelectField
            label="Sort by"
            fieldClassName="min-w-0 flex-1 sm:w-56 sm:flex-none"
            value={sort}
            options={sortOptions(hasDates)}
            disabled={!onApply}
            onChange={(event) => {
              const next = event.target.value as SearchQuery['sort'];
              setSort(next);
              onApply?.({ ...query, sort: next });
            }}
          />
        </div>
      </div>

      <p role="status" className="sr-only">
        {status === 'ready' && fallback
          ? `Live search failed. Showing results from ${formatAge(fallback.ageMs)}.`
          : status === 'ready'
            ? `${resultsHeading(total, query, destinations)}. Showing ${items.length}.`
            : status === 'error'
              ? 'Search failed.'
              : ''}
      </p>

      {fallback ? (
        <InlineMessage
          className="mt-4"
          tone="caution"
          title={`Showing results from ${formatAge(fallback.ageMs)}`}
          action={
            onRetry ? (
              <Button
                variant="secondary"
                size="sm"
                pending={status === 'loading'}
                onClick={onRetry}
              >
                {status === 'loading' ? 'Trying live search…' : 'Try live search again'}
              </Button>
            ) : null
          }
        >
          Live search is failing, so these are the last results this tab received for this search.
          Prices and availability may have changed since; both are checked again before you reserve.
        </InlineMessage>
      ) : null}

      {!hasDates && status !== 'error' ? (
        <InlineMessage
          className="mt-4"
          tone="info"
          title="Add dates to see prices"
          action={
            onChooseDates ? (
              <Button variant="secondary" size="sm" onClick={onChooseDates}>
                <IconCalendar size={16} />
                Choose dates
              </Button>
            ) : null
          }
        >
          Every price is the total for your stay, with taxes and fees included. Price filters and
          price sorting switch on once dates are set.
        </InlineMessage>
      ) : null}

      {status === 'error' && error ? (
        <InlineMessage
          className="mt-4"
          tone="critical"
          title="Stays could not be loaded"
          live="assertive"
          action={
            onRetry ? (
              <Button variant="secondary" size="sm" onClick={onRetry}>
                Try again
              </Button>
            ) : null
          }
        >
          {error.message}
        </InlineMessage>
      ) : null}

      {firstLoad ? (
        <div className="mt-4 space-y-3" aria-hidden="true">
          <ResultSkeleton />
          <ResultSkeleton />
          <ResultSkeleton />
        </div>
      ) : null}

      {showList && !firstLoad ? (
        status === 'ready' && items.length === 0 ? (
          <EmptyResults query={query} onApply={onApply} />
        ) : (
          <ol
            aria-busy={refreshing}
            aria-label="Search results"
            className={cx('mt-4 space-y-3 transition-opacity', refreshing && 'opacity-60')}
          >
            {items.map((item, index) => (
              <li key={item.accommodation.id}>
                <StayCard
                  item={item}
                  href={stayHref(item.accommodation.id)}
                  guests={query.guests}
                  preferAmenities={query.amenities}
                  variant={variant}
                  priority={index === 0}
                  onOpen={() => onOpenResult?.(item.accommodation.id, index + 1)}
                  headingRef={(el) => {
                    headings.current[index] = el;
                  }}
                />
              </li>
            ))}
          </ol>
        )
      ) : null}

      {status === 'ready' && items.length > 0 ? (
        <div className="mt-6 flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-slate">
            Showing {items.length} of {plural(total, 'stay')}
          </p>
          {moreError ? (
            <InlineMessage
              tone="critical"
              title="More stays could not be loaded"
              live="assertive"
              className="text-left"
            >
              {moreError.message}
            </InlineMessage>
          ) : null}
          {hasMore && onLoadMore ? (
            <Button variant="secondary" pending={loadingMore} onClick={() => void loadMore()}>
              {loadingMore
                ? 'Loading more stays…'
                : `Show ${Math.min(12, total - items.length)} more`}
            </Button>
          ) : hasMore ? null : (
            <p className="text-sm text-slate">That is every stay for this search.</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

function EmptyResults({
  query,
  onApply,
}: {
  query: SearchQuery;
  onApply?: (next: SearchQuery, mode?: HistoryMode) => void;
}) {
  const filtered =
    query.minRating !== undefined ||
    query.minTotalCents !== undefined ||
    query.maxTotalCents !== undefined ||
    query.amenities.length > 0;
  const clearFilters = () => {
    const next: SearchQuery = { ...query, amenities: [] };
    delete next.minRating;
    delete next.minTotalCents;
    delete next.maxTotalCents;
    onApply?.(next);
  };
  return (
    <div className="mt-4 rounded-panel border border-dashed border-control bg-paper px-5 py-8">
      <h3 className="display-tight text-2xl text-ink">No stays match this search</h3>
      <p className="mt-2 max-w-prose text-slate">
        {filtered
          ? 'Some stays are hidden by your filters. Remove a filter or two to see them.'
          : query.checkIn
            ? 'Nothing is free for every night of these dates. Try other dates or fewer guests.'
            : 'Try a city name such as Lisbon or Vienna, or clear the destination.'}
      </p>
      {onApply ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {filtered ? (
            <Button variant="secondary" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
          {query.destination !== '' ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onApply({ ...query, destination: '' })}
            >
              Search all cities
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
