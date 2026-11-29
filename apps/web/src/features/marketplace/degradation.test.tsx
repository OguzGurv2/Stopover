import {
  DEFAULT_SEARCH_QUERY,
  ServiceError,
  type AccommodationDetail,
  type ErrorCode,
  type RoomType,
  type SearchResultPage,
} from '@stopover/contracts';
import { addDays } from '@stopover/domain';
import { catalog } from '@stopover/fixtures';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider, systemClock } from '@/platform';
import { fakePlatform } from '../../../test/fake-platform';
import { StayAvailability } from './details/stay-availability';
import { StayReviews } from './details/stay-reviews';
import { forgetPages } from './search/last-good';
import { formatAge, Results } from './search/results';
import { useStaySearch } from './search/use-stay-search';

let search = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => '/stays/lis-003/',
}));

const lisbon = { ...DEFAULT_SEARCH_QUERY, destination: 'lisbon' };
const pageOf = (total: number): SearchResultPage => ({
  items: [],
  total,
  pageSize: 12,
  nextCursor: null,
});

function wrapperFor(platform: ReturnType<typeof fakePlatform>) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <PlatformProvider platform={platform}>{children}</PlatformProvider>;
  };
}

beforeEach(() => {
  forgetPages();
  search = '';
});

describe('stale-result fallback for search', () => {
  function flakySearch() {
    let fail: ErrorCode | null = null;
    const searchStays = vi.fn(() =>
      fail ? Promise.reject(new ServiceError(fail, `failed: ${fail}`)) : Promise.resolve(pageOf(7)),
    );
    return { searchStays, failWith: (code: ErrorCode | null) => (fail = code) };
  }

  it('shows the last results for the same query, with their age, when live search fails', async () => {
    const { searchStays, failWith } = flakySearch();
    const wrapper = wrapperFor(fakePlatform({ marketplace: { searchStays } }));
    const { result } = renderHook(() => useStaySearch(lisbon), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.fallback).toBeNull();

    failWith('UNAVAILABLE');
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.fallback).not.toBeNull());
    expect(result.current.status).toBe('ready');
    expect(result.current.total).toBe(7);
    expect(result.current.error?.code).toBe('UNAVAILABLE');

    failWith(null); // the backend recovers: the next request replaces the stale page
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.fallback).toBeNull());
    expect(result.current.error).toBeNull();
  });

  it('only falls back for system failures, not for answers like an invalid query', async () => {
    const { searchStays, failWith } = flakySearch();
    const wrapper = wrapperFor(fakePlatform({ marketplace: { searchStays } }));
    const { result } = renderHook(() => useStaySearch(lisbon), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    failWith('VALIDATION_FAILED');
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.fallback).toBeNull();
  });

  it('shows the error when there is nothing earlier to fall back on', async () => {
    const searchStays = vi.fn(() => Promise.reject(new ServiceError('TIMEOUT', 'late')));
    const wrapper = wrapperFor(fakePlatform({ marketplace: { searchStays } }));
    const { result } = renderHook(() => useStaySearch(lisbon), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.fallback).toBeNull();
  });

  it('labels the fallback and offers a live retry', async () => {
    const onRetry = vi.fn();
    render(
      <Results
        query={lisbon}
        destinations={[]}
        status="ready"
        items={[]}
        total={0}
        hasMore={false}
        fallback={{ receivedAt: 0, ageMs: 3 * 60_000 + 5_000 }}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText('Showing results from 3 minutes ago')).toBeVisible();
    expect(screen.getByText(/Live search is failing/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Try live search again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('words the age plainly', () => {
    expect(formatAge(20_000)).toBe('less than a minute ago');
    expect(formatAge(60_000)).toBe('1 minute ago');
    expect(formatAge(89 * 60_000)).toBe('89 minutes ago');
    expect(formatAge(3 * 3_600_000)).toBe('3 hours ago');
  });
});

describe('stay page degradation', () => {
  const stay = catalog.accommodations.find((a) => a.id === 'lis-003')!;
  const rooms = catalog.roomTypes.filter((r: RoomType) => r.accommodationId === 'lis-003');

  it('renders without reviews, says so, and loads them on request once the service is back', async () => {
    // Without IntersectionObserver the section loads at once (its documented fallback).
    vi.stubGlobal('IntersectionObserver', undefined);
    let down = true;
    const getStay = vi.fn(() =>
      down
        ? Promise.reject(new ServiceError('UNAVAILABLE', 'The review service is not responding.'))
        : Promise.resolve({ reviews: [] } as unknown as AccommodationDetail),
    );
    render(
      <PlatformProvider platform={fakePlatform({ marketplace: { getStay } })}>
        <StayReviews accommodationId="lis-003" reviewCount={3} />
      </PlatformProvider>,
    );
    expect(await screen.findByText('Reviews are unavailable right now')).toBeVisible();
    expect(screen.getByText(/The rest of this page works without them/)).toBeVisible();
    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Load reviews again' }));
    await waitFor(() => expect(screen.queryByText('Reviews are unavailable right now')).toBeNull());
    vi.unstubAllGlobals();
  });

  it('turns into browse-only when availability fails, without hiding the rooms', async () => {
    const checkIn = addDays(systemClock.today(), 20);
    search = `checkin=${checkIn}&checkout=${addDays(checkIn, 2)}`;
    const checkAvailability = vi.fn(() =>
      Promise.reject(
        new ServiceError('UNAVAILABLE', 'The availability service is not responding.'),
      ),
    );
    render(
      <PlatformProvider platform={fakePlatform({ marketplace: { checkAvailability } })}>
        <StayAvailability
          stay={stay}
          accommodationId="lis-003"
          cancellationPolicy={stay.cancellationPolicy}
          roomTypes={rooms}
        />
      </PlatformProvider>,
    );
    expect(
      await screen.findByText("Browse only: availability can't be checked right now"),
    ).toBeVisible();
    for (const room of rooms)
      expect(screen.getByRole('heading', { name: room.name })).toBeVisible();
    expect(screen.queryByRole('link', { name: /^Reserve / })).toBeNull();
    expect(screen.getAllByText(/can.t be checked right now, so this room/)).toHaveLength(
      rooms.length,
    );
  });
});
