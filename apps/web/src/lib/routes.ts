import {
  DEFAULT_GUESTS,
  SEARCH_PARAM,
  serializeSearchQuery,
  type SearchQuery,
} from '@stopover/contracts';

/**
 * Every in-app URL is built here. Paths end in "/" because the static export writes
 * `route/index.html` (works on any static host, GitHub Pages included). Next's `Link` and
 * router add the base path; plain `<form action>` URLs go through `withBasePath`.
 */
export interface StayParams {
  checkIn?: string;
  checkOut?: string;
  guests?: number;
}

function stayParams(params: StayParams, extra: Record<string, string> = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) search.set(key, value);
  if (params.checkIn && params.checkOut) {
    search.set(SEARCH_PARAM.checkIn, params.checkIn);
    search.set(SEARCH_PARAM.checkOut, params.checkOut);
  }
  if (params.guests !== undefined && params.guests !== DEFAULT_GUESTS) {
    search.set(SEARCH_PARAM.guests, String(params.guests));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const BOOKING_PARAM = { room: 'room' } as const;

export const routes = {
  search: (query?: Partial<SearchQuery>) => {
    if (!query) return '/';
    const qs = serializeSearchQuery({
      destination: '',
      guests: DEFAULT_GUESTS,
      amenities: [],
      sort: 'recommended',
      ...query,
    }).toString();
    return qs ? `/?${qs}` : '/';
  },
  stay: (id: string, params: StayParams = {}) => `/stays/${id}/${stayParams(params)}`,
  book: (id: string, roomTypeId: string, params: StayParams) =>
    `/stays/${id}/book/${stayParams(params, { [BOOKING_PARAM.room]: roomTypeId })}`,
  trips: () => '/trips/',
  engineering: () => '/engineering/',
  experiments: () => '/engineering/experiments/',
  reliability: () => '/engineering/reliability/',
} as const;

/** The configured base path (GitHub Pages project sites live under "/<repo>"). */
export const BASE_PATH = normaliseBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

export function normaliseBasePath(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (trimmed === '') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/** For URLs Next does not rewrite itself, such as a plain GET form's `action`. */
export function withBasePath(path: string): string {
  return `${BASE_PATH}${path}`;
}
