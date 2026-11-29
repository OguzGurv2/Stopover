'use client';

import { DEFAULT_SEARCH_QUERY, type SearchQuery, type SearchResultPage } from '@stopover/contracts';
import { Button, IconFilters } from '@stopover/ui';
import { useCallback, useState, type ReactNode } from 'react';
import { useFeatureFlag, useToday, useTrack } from '@/platform';
import type { StayCardVariant } from '../components/stay-card';
import { rememberResultPosition } from '../result-position';
import { Filters } from './filters';
import { Results } from './results';
import { SearchForm, type DestinationOption } from './search-form';
import { countFilters, useSearchQuery, type HistoryMode } from './use-search-query';
import { useStaySearch } from './use-stay-search';

export interface SearchPageProps {
  /** First page for the default query, rendered at build time. */
  initialPage: SearchResultPage;
  destinations: readonly DestinationOption[];
}

function SearchLayout({
  form,
  filters,
  results,
}: {
  form: ReactNode;
  filters: ReactNode;
  results: ReactNode;
}) {
  return (
    <>
      <section aria-labelledby="search-title" className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-4 pt-6 pb-5 sm:px-6 lg:pt-8">
          <h1 id="search-title" className="display-tight text-4xl text-ink sm:text-5xl">
            Find a short stay
          </h1>
          <p className="mt-2 max-w-[68ch] text-base text-slate">
            Eight European cities. Every price shown is the total for your dates, with taxes and
            fees included.
          </p>
          <div className="mt-5">{form}</div>
        </div>
      </section>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-10 lg:py-8">
        {filters}
        {results}
      </div>
    </>
  );
}

/**
 * The search page once JavaScript runs: URL-driven state, live results, filters.
 *
 * The card design comes from the `search-card` flag. Until the participant's assignment is known
 * the control design is shown (the same as the pre-rendered page) and no exposure is logged; a
 * participant in B therefore sees A for a moment on first load, the usual cost of assigning in
 * the browser on a static page. The exposure is logged only once B is actually on screen.
 */
export function SearchPage({ initialPage, destinations }: SearchPageProps) {
  const cards = useFeatureFlag('search-card');
  const variant: StayCardVariant = cards.value;
  const { logExposure } = cards;
  const onCardsShown = useCallback(() => logExposure('search-results'), [logExposure]);
  const { query, setQuery } = useSearchQuery();
  const today = useToday();
  const track = useTrack();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const search = useStaySearch(query, {
    initialPage,
    onSearched: (page) =>
      track({
        type: 'search_performed',
        properties: {
          destination: query.destination,
          checkIn: query.checkIn ?? null,
          checkOut: query.checkOut ?? null,
          guests: query.guests,
          sort: query.sort,
          filterCount: countFilters(query),
          resultCount: page.total,
        },
      }),
  });
  const apply = (next: SearchQuery, mode?: HistoryMode) => setQuery(next, mode);
  const activeFilters = countFilters(query);

  return (
    <SearchLayout
      form={<SearchForm query={query} destinations={destinations} today={today} onApply={apply} />}
      filters={
        <div id="filters-panel" className={filtersOpen ? 'block' : 'hidden lg:block'}>
          <Filters query={query} onApply={apply} />
        </div>
      }
      results={
        <Results
          query={query}
          destinations={destinations}
          status={search.status}
          items={search.items}
          total={search.total}
          hasMore={search.nextCursor !== null}
          stale={search.stale}
          fallback={search.fallback}
          error={search.error}
          loadingMore={search.loadingMore}
          moreError={search.moreError}
          variant={variant}
          onCardsShown={cards.ready ? onCardsShown : undefined}
          onApply={apply}
          onRetry={search.retry}
          onLoadMore={search.loadMore}
          onOpenResult={rememberResultPosition}
          onChooseDates={() =>
            document.querySelector<HTMLInputElement>('input[name="checkin"]')?.focus()
          }
          filtersToggle={
            <Button
              variant="secondary"
              className="lg:hidden"
              aria-expanded={filtersOpen}
              aria-controls="filters-panel"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <IconFilters size={18} />
              Filters{activeFilters > 0 ? ` (${activeFilters})` : ''}
            </Button>
          }
        />
      }
    />
  );
}

/**
 * The same page before JavaScript runs (and the Suspense fallback while it loads): the default
 * results pre-rendered at build time and a plain GET search form. Filters need JavaScript.
 */
export function StaticSearchPage({ initialPage, destinations }: SearchPageProps) {
  return (
    <SearchLayout
      form={<SearchForm query={DEFAULT_SEARCH_QUERY} destinations={destinations} today={null} />}
      filters={
        <div className="hidden lg:block">
          <noscript>
            <p className="mb-4 rounded-control border border-caution/30 bg-caution-tint px-3 py-2 text-sm text-ink">
              Filters, sorting and live search need JavaScript. Without it you can still browse the
              recommended stays and open any of them.
            </p>
          </noscript>
          <Filters query={DEFAULT_SEARCH_QUERY} />
        </div>
      }
      results={
        <Results
          query={DEFAULT_SEARCH_QUERY}
          destinations={destinations}
          status="ready"
          items={initialPage.items}
          total={initialPage.total}
          hasMore={initialPage.nextCursor !== null}
        />
      }
    />
  );
}
