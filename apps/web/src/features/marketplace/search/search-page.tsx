'use client';

import { DEFAULT_SEARCH_QUERY, type SearchQuery, type SearchResultPage } from '@stopover/contracts';
import { Button, IconFilters } from '@stopover/ui';
import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useState, type ReactNode } from 'react';
import { routes, withBasePath } from '@/lib/routes';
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

const QUICK_DESTINATIONS = ['Amsterdam', 'Lisbon', 'Paris', 'Rome'] as const;

function SearchLayout({
  form,
  filters,
  results,
  query,
}: {
  form: ReactNode;
  filters: ReactNode;
  results: ReactNode;
  query?: SearchQuery;
}) {
  return (
    <>
      <section
        aria-labelledby="search-title"
        className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-6 lg:px-8"
      >
        <div className="isolate grid overflow-hidden rounded-[1.6rem] bg-ink md:min-h-70 md:grid-cols-[1.07fr_0.93fr] lg:min-h-94 lg:grid-cols-[1fr_1fr] lg:rounded-[2rem]">
          <div className="stopover-hero-copy relative px-5 pt-7 pb-6 sm:px-9 sm:pt-10 sm:pb-9 lg:px-12 lg:pt-11 lg:pb-15">
            <h1
              id="search-title"
              className="font-display text-[clamp(3.45rem,7vw,6.6rem)] leading-[0.92] font-[800] tracking-[-0.055em] text-white"
            >
              Find a <span className="block text-brand-sky">short stay</span>
            </h1>
            <p className="mt-4 max-w-[32ch] text-base text-white/90 sm:mt-5 sm:text-lg">
              Eight European cities. See the total for your dates, including taxes and fees.
            </p>
          </div>
          <figure className="relative isolate min-h-33 overflow-hidden bg-canal md:min-h-full">
            <picture className="absolute inset-0">
              <source
                media="(max-width: 767px)"
                srcSet={withBasePath('/lisbon-tram-mobile.webp')}
              />
              <Image
                src={withBasePath('/lisbon-tram.webp')}
                alt="A yellow tram passes the historic buildings of Lisbon."
                width={1216}
                height={864}
                unoptimized
                loading="eager"
                fetchPriority="high"
                className="stopover-hero-photo size-full object-cover object-[50%_64%]"
              />
            </picture>
            <figcaption className="absolute right-3 bottom-3 flex items-center gap-2 rounded-control bg-ink px-3 py-1.5 text-xs text-white sm:right-5 sm:bottom-5 lg:bottom-12">
              <span className="size-1.5 rounded-full bg-brand-sky" aria-hidden="true" />
              <a
                href="https://unsplash.com/photos/yellow-tram-on-a-street-in-lisbon-portugal-jF_7Fr2izAQ"
                aria-label="Lisbon, Portugal. Photo by Felicia Varzari on Unsplash"
                className="rounded-plate underline-offset-2 hover:underline focus-visible:outline-brand-sky"
              >
                Lisbon, Portugal
              </a>
            </figcaption>
          </figure>
        </div>
        <div className="relative z-10 mt-3 rounded-panel border border-rule bg-paper p-3 sm:p-5 lg:mx-7 lg:-mt-8 lg:px-6 lg:py-4">
          <noscript>
            <p className="mb-4 rounded-control bg-caution-tint px-3 py-2 text-sm text-ink">
              Filters, sorting and live search need JavaScript. You can still browse the recommended
              stays and open any of them.
            </p>
          </noscript>
          {form}
          {query ? (
            <nav
              aria-label="Browse by city"
              className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-rule/65 pt-2 sm:mt-4"
            >
              <span className="mr-1.5 basis-full text-sm font-medium text-slate sm:basis-auto">
                Browse by city
              </span>
              {QUICK_DESTINATIONS.map((city) => {
                const selected = query.destination.toLowerCase() === city.toLowerCase();
                return (
                  <Link
                    key={city}
                    href={routes.search({ ...query, destination: city, cursor: undefined })}
                    prefetch={false}
                    scroll={false}
                    aria-current={selected ? 'true' : undefined}
                    className="inline-flex min-h-8 items-center rounded-full px-2.5 text-sm font-semibold text-canal transition-colors hover:bg-canal-tint aria-[current=true]:bg-brand-sky aria-[current=true]:text-ink"
                  >
                    {city}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-7 sm:px-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-9 lg:px-8 lg:py-10">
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
      query={query}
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
