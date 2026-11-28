'use client';

import {
  parseSearchParams,
  serializeSearchQuery,
  type SearchParamIssue,
  type SearchQuery,
} from '@stopover/contracts';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo } from 'react';
import { BASE_PATH } from '@/lib/routes';

export type HistoryMode = 'push' | 'replace';

export interface SearchQueryState {
  /** Always valid: invalid URL parameters are dropped by `parseSearchParams`. */
  query: SearchQuery;
  issues: SearchParamIssue[];
  setQuery: (next: SearchQuery, mode?: HistoryMode) => void;
}

/**
 * The URL is the single source of truth for search state. Changes go through the History API
 * (which Next's router observes), so back and forward replay searches and every result list
 * has a shareable link. The pagination cursor is never written: "Show more" is page state.
 */
export function useSearchQuery(): SearchQueryState {
  const params = useSearchParams();
  const pathname = usePathname();
  const raw = params.toString();
  const { query, issues } = useMemo(() => {
    const parsed = parseSearchParams(raw);
    const { cursor: _cursor, ...withoutCursor } = parsed.query;
    return { query: withoutCursor, issues: parsed.issues };
  }, [raw]);

  const setQuery = useCallback(
    (next: SearchQuery, mode: HistoryMode = 'push') => {
      const { cursor: _cursor, ...rest } = next;
      const qs = serializeSearchQuery(rest).toString();
      if (qs === raw) return;
      const url = `${BASE_PATH}${pathname}${qs ? `?${qs}` : ''}`;
      if (mode === 'push') window.history.pushState(null, '', url);
      else window.history.replaceState(null, '', url);
    },
    [pathname, raw],
  );

  return { query, issues, setQuery };
}

/** Number of active refinements (each amenity counts), as reported in analytics. */
export function countFilters(query: SearchQuery): number {
  return (
    (query.minTotalCents === undefined ? 0 : 1) +
    (query.maxTotalCents === undefined ? 0 : 1) +
    (query.minRating === undefined ? 0 : 1) +
    query.amenities.length
  );
}
