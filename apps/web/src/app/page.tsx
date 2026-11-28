import { DEFAULT_SEARCH_QUERY } from '@stopover/contracts';
import { searchStays } from '@stopover/domain';
import { catalog, CATALOG_ANCHOR_DATE, INVENTORY_SEED } from '@stopover/fixtures';
import { Suspense } from 'react';
import { SearchPage, StaticSearchPage } from '@/features/marketplace/search/search-page';

/**
 * Pre-rendered at build time: the recommended stays for the default query (no dates, so no
 * prices and nothing that can go stale) and a plain GET form. JavaScript then takes over and
 * drives everything from the URL.
 */
export default function HomePage() {
  const initialPage = searchStays(catalog, DEFAULT_SEARCH_QUERY, {
    seed: INVENTORY_SEED,
    today: CATALOG_ANCHOR_DATE, // not used without dates; fixed so the build is reproducible
  });
  const destinations = catalog.destinations.map(({ id, name, country }) => ({ id, name, country }));
  return (
    <Suspense fallback={<StaticSearchPage initialPage={initialPage} destinations={destinations} />}>
      <SearchPage initialPage={initialPage} destinations={destinations} />
    </Suspense>
  );
}
