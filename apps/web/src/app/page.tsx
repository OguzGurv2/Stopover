import { BRAND, DEFAULT_SEARCH_QUERY } from '@stopover/contracts';
import { searchStays } from '@stopover/domain';
import { catalog, CATALOG_ANCHOR_DATE, INVENTORY_SEED } from '@stopover/fixtures';

/**
 * Phase 1 wiring check, rendered at build time: proves the static export can import the
 * contracts, domain and fixtures packages. Replaced by the marketplace in Phase 2.
 */
export default function HomePage() {
  const results = searchStays(catalog, DEFAULT_SEARCH_QUERY, {
    seed: INVENTORY_SEED,
    today: CATALOG_ANCHOR_DATE, // unused without dates; fixed so the build is reproducible
  });

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="text-2xl font-semibold">{BRAND.name}</h1>
      <p className="mt-2">{BRAND.tagline}</p>
      <p className="mt-6 text-sm">
        Work in progress. The synthetic catalog has {catalog.accommodations.length} stays in{' '}
        {catalog.destinations.length} cities ({catalog.destinations.map((d) => d.name).join(', ')});{' '}
        {results.total} have a room for {DEFAULT_SEARCH_QUERY.guests} guests.
      </p>
      <p className="mt-2 text-sm">{BRAND.disclaimer}</p>
    </main>
  );
}
