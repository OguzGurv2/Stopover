'use client';

import {
  DEFAULT_SEARCH_QUERY,
  serializeSearchQuery,
  ServiceError,
  type SearchQuery,
  type SearchResultItem,
  type SearchResultPage,
} from '@stopover/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError, useServices } from '@/platform';

export type SearchStatus = 'loading' | 'ready' | 'error';

export interface StaySearchState {
  status: SearchStatus;
  /** Results so far (kept while a new search loads, so the list does not flash empty). */
  items: SearchResultItem[];
  total: number;
  nextCursor: string | null;
  error: ServiceError | null;
  /** Key of the query the items belong to. */
  resultKey: string | null;
  loadingMore: boolean;
  moreError: ServiceError | null;
}

export interface StaySearch extends StaySearchState {
  retry: () => void;
  loadMore: () => Promise<number>;
  /** True while the shown items belong to an older query. */
  stale: boolean;
}

export function queryKey(query: SearchQuery): string {
  const { cursor: _cursor, ...rest } = query;
  return serializeSearchQuery(rest).toString();
}

const DEFAULT_KEY = queryKey(DEFAULT_SEARCH_QUERY);

function toServiceError(error: unknown): ServiceError {
  return ServiceError.is(error)
    ? error
    : new ServiceError('INTERNAL', 'Something went wrong', { cause: error });
}

/**
 * Runs the search for `query` and appends further pages on request.
 *
 * - Each query change aborts the request in flight (AbortController), so a slow answer to an
 *   old query can never overwrite a newer one.
 * - Pagination is keyset-based: `loadMore` passes the last page's opaque cursor, so results do
 *   not shift or repeat even if availability changes between pages.
 * - `initialPage` is the page pre-rendered at build time for the default query; it is reused
 *   instead of fetched again (no dates means no prices and no inventory to go stale).
 */
export function useStaySearch(
  query: SearchQuery,
  options: { initialPage?: SearchResultPage; onSearched?: (page: SearchResultPage) => void } = {},
): StaySearch {
  const services = useServices();
  const key = queryKey(query);
  const initial = options.initialPage && key === DEFAULT_KEY ? options.initialPage : undefined;
  const [state, setState] = useState<StaySearchState>(() => ({
    status: initial ? 'ready' : 'loading',
    items: initial?.items ?? [],
    total: initial?.total ?? 0,
    nextCursor: initial?.nextCursor ?? null,
    error: null,
    resultKey: initial ? DEFAULT_KEY : null,
    loadingMore: false,
    moreError: null,
  }));
  const [attempt, setAttempt] = useState(0);
  const skipFirst = useRef(Boolean(initial));
  const moreController = useRef<AbortController | null>(null);
  const onSearched = useRef(options.onSearched);
  onSearched.current = options.onSearched;
  const queryRef = useRef(query);
  queryRef.current = query;

  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    const controller = new AbortController();
    moreController.current?.abort();
    setState((s) => ({
      ...s,
      status: 'loading',
      error: null,
      moreError: null,
      loadingMore: false,
    }));
    services.marketplace.searchStays(queryRef.current, { signal: controller.signal }).then(
      (page) => {
        setState({
          status: 'ready',
          items: page.items,
          total: page.total,
          nextCursor: page.nextCursor,
          error: null,
          resultKey: key,
          loadingMore: false,
          moreError: null,
        });
        onSearched.current?.(page);
      },
      (error: unknown) => {
        if (isAbortError(error)) return;
        setState((s) => ({ ...s, status: 'error', error: toServiceError(error) }));
      },
    );
    return () => controller.abort();
  }, [services, key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = useCallback(async (): Promise<number> => {
    const cursor = state.nextCursor;
    if (!cursor || state.loadingMore) return 0;
    const controller = new AbortController();
    moreController.current = controller;
    setState((s) => ({ ...s, loadingMore: true, moreError: null }));
    try {
      const page = await services.marketplace.searchStays(
        { ...queryRef.current, cursor },
        { signal: controller.signal },
      );
      setState((s) => ({
        ...s,
        items: [...s.items, ...page.items],
        total: page.total,
        nextCursor: page.nextCursor,
        loadingMore: false,
      }));
      return page.items.length;
    } catch (error) {
      if (!isAbortError(error)) {
        setState((s) => ({ ...s, loadingMore: false, moreError: toServiceError(error) }));
      }
      return 0;
    }
  }, [services, state.nextCursor, state.loadingMore]);

  return { ...state, retry, loadMore, stale: state.resultKey !== key };
}
