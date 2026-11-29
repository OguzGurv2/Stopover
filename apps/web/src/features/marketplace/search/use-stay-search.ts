'use client';

import {
  DEFAULT_SEARCH_QUERY,
  serializeSearchQuery,
  ServiceError,
  type SearchQuery,
  type SearchResultItem,
  type SearchResultPage,
} from '@stopover/contracts';
import { BAD_EVENT_CODES } from '@stopover/domain';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError, usePlatform } from '@/platform';
import { lastGoodPage, rememberPage } from './last-good';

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
  /**
   * Set while live search is failing and the items are the last ones received for this query:
   * when they arrived and how old they were when the fallback kicked in.
   */
  stale: { receivedAt: number; ageMs: number } | null;
}

export interface StaySearch extends Omit<StaySearchState, 'stale'> {
  retry: () => void;
  loadMore: () => Promise<number>;
  /** True while the shown items belong to an older query. */
  stale: boolean;
  /** The stale-result fallback, when live search is failing (see `StaySearchState`). */
  fallback: StaySearchState['stale'];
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
 * - In demo mode, `initialPage` is the pre-rendered default page; it is reused
 *   instead of fetched again (no dates means no prices and no inventory to go stale).
 * - Stale-result fallback: when the search fails for a system reason (the same failures that
 *   count against the search SLO: unavailable, internal error, timeout) and this tab has
 *   results for the same query from earlier, those are shown, with their age, instead of an
 *   error. Answers such as an invalid query still show the error.
 */
export function useStaySearch(
  query: SearchQuery,
  options: { initialPage?: SearchResultPage; onSearched?: (page: SearchResultPage) => void } = {},
): StaySearch {
  const { mode, services } = usePlatform();
  const key = queryKey(query);
  const cacheKey = mode === 'local' ? `local:${key}` : key;
  const initial = mode === 'demo' && key === DEFAULT_KEY ? options.initialPage : undefined;
  const [state, setState] = useState<StaySearchState>(() => ({
    status: initial ? 'ready' : 'loading',
    items: initial?.items ?? [],
    total: initial?.total ?? 0,
    nextCursor: initial?.nextCursor ?? null,
    error: null,
    resultKey: initial ? DEFAULT_KEY : null,
    loadingMore: false,
    moreError: null,
    stale: null,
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
        rememberPage(cacheKey, page);
        setState({
          status: 'ready',
          items: page.items,
          total: page.total,
          nextCursor: page.nextCursor,
          error: null,
          resultKey: key,
          loadingMore: false,
          moreError: null,
          stale: null,
        });
        onSearched.current?.(page);
      },
      (error: unknown) => {
        if (isAbortError(error)) return;
        const failure = toServiceError(error);
        const fallback = BAD_EVENT_CODES.has(failure.code) ? lastGoodPage(cacheKey) : undefined;
        if (fallback) {
          setState({
            status: 'ready',
            items: fallback.page.items,
            total: fallback.page.total,
            nextCursor: fallback.page.nextCursor,
            error: failure,
            resultKey: key,
            loadingMore: false,
            moreError: null,
            stale: { receivedAt: fallback.receivedAt, ageMs: Date.now() - fallback.receivedAt },
          });
          return;
        }
        setState((s) => ({ ...s, status: 'error', error: failure, stale: null }));
      },
    );
    return () => controller.abort();
  }, [services, key, cacheKey, attempt]);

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

  const { stale: fallback, ...rest } = state;
  return { ...rest, retry, loadMore, stale: state.resultKey !== key, fallback };
}
