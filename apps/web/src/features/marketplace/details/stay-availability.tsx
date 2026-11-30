'use client';

import {
  MAX_GUESTS,
  parseSearchParams,
  SEARCH_PARAM,
  ServiceError,
  type AvailabilityResponse,
  type CancellationPolicy,
  type RoomAvailability,
  type RoomType,
} from '@stopover/contracts';
import { addDays, BAD_EVENT_CODES, BOOKING_HORIZON_DAYS } from '@stopover/domain';
import {
  Button,
  DateRangeField,
  IconArea,
  IconBed,
  IconGuests,
  InlineMessage,
  LinkButton,
  Skeleton,
  StepperField,
  type DateRange,
} from '@stopover/ui';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatNights, formatStayDates, money, plural } from '@/lib/format';
import { BASE_PATH, routes } from '@/lib/routes';
import { isAbortError, useServices, useToday } from '@/platform';
import { PriceBreakdown } from '../components/price-breakdown';
import { CancellationTerms } from '../components/stay-facts';
import type { FacadeInput } from '../illustration/facade';
import { roomPhotos } from '../media/photos';
import { StayPhoto } from '../media/stay-photo';
import { dateErrors } from '../search/search-form';

export interface StayAvailabilityProps {
  /** For the room photos and their drawing placeholder. */
  stay: FacadeInput;
  accommodationId: string;
  cancellationPolicy: CancellationPolicy;
  roomTypes: readonly RoomType[];
}

type AvailabilityState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; response: AvailabilityResponse }
  | { status: 'error'; error: ServiceError };

/** Rooms with live availability and the full price for the dates in the URL. */
export function StayAvailability({
  stay: stayFacade,
  accommodationId,
  cancellationPolicy,
  roomTypes,
}: StayAvailabilityProps) {
  const params = useSearchParams();
  const pathname = usePathname();
  const services = useServices();
  const today = useToday();
  const { query } = parseSearchParams(params.toString());
  const stay =
    query.checkIn && query.checkOut ? { checkIn: query.checkIn, checkOut: query.checkOut } : null;
  const [draft, setDraft] = useState<DateRange>({
    checkIn: stay?.checkIn ?? '',
    checkOut: stay?.checkOut ?? '',
  });
  const [guests, setGuests] = useState(query.guests);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { key: string; response: AvailabilityResponse } | { key: string; error: ServiceError } | null
  >(null);
  const [showErrors, setShowErrors] = useState(false);

  // Keep the form in step with the URL (back/forward), adjusting state during render.
  const urlStay = `${query.checkIn ?? ''}|${query.checkOut ?? ''}|${query.guests}`;
  const [seenStay, setSeenStay] = useState(urlStay);
  if (seenStay !== urlStay) {
    setSeenStay(urlStay);
    setDraft({ checkIn: query.checkIn ?? '', checkOut: query.checkOut ?? '' });
    setGuests(query.guests);
  }

  const urlErrors = stay && today ? dateErrors(stay, today) : {};
  const urlDatesValid = stay !== null && Object.keys(urlErrors).length === 0;
  /** Identifies the request the URL's dates need; null when there is nothing to ask. */
  const requestKey =
    stay && today && urlDatesValid
      ? [stay.checkIn, stay.checkOut, query.guests, attempt].join('|')
      : null;

  useEffect(() => {
    if (requestKey === null) return;
    const [checkIn = '', checkOut = '', guestsText = '2'] = requestKey.split('|');
    const controller = new AbortController();
    services.marketplace
      .checkAvailability(
        { accommodationId, checkIn, checkOut, guests: Number(guestsText) },
        { signal: controller.signal },
      )
      .then(
        (response) => setResult({ key: requestKey, response }),
        (error: unknown) => {
          if (isAbortError(error)) return;
          setResult({
            key: requestKey,
            error: ServiceError.is(error)
              ? error
              : new ServiceError('INTERNAL', 'Availability could not be checked'),
          });
        },
      );
    return () => controller.abort();
  }, [services, accommodationId, requestKey]);

  const state: AvailabilityState =
    requestKey === null
      ? { status: 'idle' }
      : result?.key !== requestKey
        ? { status: 'loading' }
        : 'response' in result
          ? { status: 'ready', response: result.response }
          : { status: 'error', error: result.error };

  const draftErrors = dateErrors(draft, today);
  const update = () => {
    setShowErrors(true);
    if (Object.keys(draftErrors).length > 0) return;
    const next = new URLSearchParams();
    if (draft.checkIn && draft.checkOut) {
      next.set(SEARCH_PARAM.checkIn, draft.checkIn);
      next.set(SEARCH_PARAM.checkOut, draft.checkOut);
    }
    if (guests !== 2) next.set(SEARCH_PARAM.guests, String(guests));
    const qs = next.toString();
    window.history.pushState(null, '', `${BASE_PATH}${pathname}${qs ? `?${qs}` : ''}`);
  };

  const rooms = state.status === 'ready' ? state.response.rooms : null;
  /** A system failure (not a bad request): the page degrades to browsing the rooms. */
  const browseOnly = state.status === 'error' && BAD_EVENT_CODES.has(state.error.code);
  const freeUntil = state.status === 'ready' ? state.response.freeCancellationUntil : undefined;

  return (
    <div>
      <form
        className="grid gap-3 rounded-panel border border-rule bg-paper p-4 sm:grid-cols-[minmax(0,1fr)_9.5rem] sm:items-start md:grid-cols-[minmax(0,1fr)_9.5rem_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          update();
        }}
      >
        <DateRangeField
          legend="Your dates"
          hideLegend
          className="min-w-0"
          checkIn={draft.checkIn}
          checkOut={draft.checkOut}
          onChange={(range) => {
            setDraft(range);
            setShowErrors(false);
          }}
          min={today ?? undefined}
          max={today ? addDays(today, BOOKING_HORIZON_DAYS) : undefined}
          names={{ checkIn: SEARCH_PARAM.checkIn, checkOut: SEARCH_PARAM.checkOut }}
          errors={showErrors ? draftErrors : {}}
        />
        <StepperField
          label="Guests"
          name={SEARCH_PARAM.guests}
          value={guests}
          min={1}
          max={MAX_GUESTS}
          onValueChange={setGuests}
          decrementLabel="Remove a guest"
          incrementLabel="Add a guest"
          describeValue={(n) => plural(n, 'guest')}
        />
        <div className="sm:col-span-2 md:col-span-1 md:pt-6">
          <Button type="submit" variant="primary" className="w-full md:w-auto">
            Check availability
          </Button>
        </div>
      </form>

      <div aria-live="polite" className="mt-3 text-sm text-slate">
        {state.status === 'ready'
          ? `${formatStayDates(state.response.checkIn, state.response.checkOut)}, ${formatNights(state.response.checkIn, state.response.checkOut)}, ${plural(state.response.guests, 'guest')}. ${plural(state.response.rooms.filter((r) => r.status === 'available').length, 'room')} available.`
          : state.status === 'loading'
            ? 'Checking availability…'
            : ''}
      </div>

      {stay && today && !urlDatesValid ? (
        <InlineMessage tone="caution" className="mt-3" title="These dates cannot be booked">
          {Object.values(urlErrors).join('. ')}. Choose other dates above.
        </InlineMessage>
      ) : null}

      {state.status === 'error' && browseOnly ? (
        <InlineMessage
          tone="caution"
          className="mt-3"
          live="polite"
          title="Browse only: availability can't be checked right now"
          action={
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Check availability again
            </Button>
          }
        >
          <p>
            You can read about every room below. Prices and reserving need a live availability
            check, so they come back when it answers.
          </p>
          <p className="mt-1 text-sm text-slate">{state.error.message}</p>
        </InlineMessage>
      ) : state.status === 'error' ? (
        <InlineMessage
          tone="critical"
          className="mt-3"
          live="assertive"
          title="Availability could not be checked"
          action={
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          {state.error.message}
        </InlineMessage>
      ) : null}

      <RoomList
        stay={stayFacade}
        accommodationId={accommodationId}
        roomTypes={roomTypes}
        rooms={rooms}
        dates={
          state.status === 'ready'
            ? { checkIn: state.response.checkIn, checkOut: state.response.checkOut }
            : null
        }
        loading={state.status === 'loading'}
        unavailable={browseOnly}
        cancellationPolicy={cancellationPolicy}
        freeUntil={freeUntil}
        guests={query.guests}
      />
    </div>
  );
}

export interface RoomListProps {
  stay: FacadeInput;
  accommodationId: string;
  roomTypes: readonly RoomType[];
  /** Null without dates (or while loading). */
  rooms: readonly RoomAvailability[] | null;
  /** The stay the `rooms` answer is for. */
  dates: { checkIn: string; checkOut: string } | null;
  loading?: boolean;
  /** Availability is down: rooms are shown for browsing, without prices. */
  unavailable?: boolean;
  cancellationPolicy: CancellationPolicy;
  freeUntil?: string | null;
  guests: number;
}

/** Room facts are static; the status and price column depends on the dates. */
export function RoomList({
  stay,
  accommodationId,
  roomTypes,
  rooms,
  dates,
  loading = false,
  unavailable = false,
  cancellationPolicy,
  freeUntil,
  guests,
}: RoomListProps) {
  const byId = new Map(rooms?.map((r) => [r.roomTypeId, r]));
  const photos = roomPhotos(
    stay,
    roomTypes.map((r) => r.id),
  );
  return (
    <>
      <CancellationTerms
        policy={cancellationPolicy}
        freeUntil={dates ? freeUntil : undefined}
        className="mt-3"
      />
      <ul className="mt-3 space-y-3" aria-busy={loading}>
        {roomTypes.map((room) => {
          const availability = byId.get(room.id);
          return (
            <li
              key={room.id}
              className="grid gap-4 overflow-hidden rounded-panel border border-rule bg-paper p-4 focus-within:border-canal/50 motion-safe:transition-colors sm:grid-cols-[9rem_minmax(0,1fr)] md:grid-cols-[10rem_minmax(0,1fr)] lg:grid-cols-[10rem_minmax(0,1fr)_17rem]"
            >
              <StayPhoto
                stay={stay}
                photo={photos[room.id]!}
                alt={`${photos[room.id]!.alt} (stock photo)`}
                sizes="(min-width: 768px) 176px, (min-width: 640px) 160px, 440px"
                className="-mx-4 -mt-4 aspect-[3/2] sm:mx-0 sm:-my-4 sm:-ml-4 sm:aspect-auto sm:min-h-36 sm:self-stretch"
              />
              <div className="min-w-0">
                <h3 className="display-tight text-2xl text-ink">{room.name}</h3>
                <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate">
                  <li className="inline-flex items-center gap-1.5">
                    <IconBed size={16} />
                    {room.bedConfiguration}
                  </li>
                  <li className="inline-flex items-center gap-1.5">
                    <IconGuests size={16} />
                    Sleeps {room.maxGuests}
                  </li>
                  <li className="inline-flex items-center gap-1.5">
                    <IconArea size={16} />
                    {room.sizeSqm} m²
                  </li>
                </ul>
                <p className="mt-2 max-w-[60ch] text-sm text-ink">{room.description}</p>
              </div>
              <div className="min-w-0 rounded-control bg-platform p-3 sm:col-span-2 lg:col-span-1 lg:self-start">
                <RoomStatus
                  accommodationId={accommodationId}
                  room={room}
                  availability={availability}
                  loading={loading}
                  unavailable={unavailable}
                  hasDates={dates !== null || loading}
                  guests={guests}
                  stay={dates}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function RoomStatus({
  accommodationId,
  room,
  availability,
  loading,
  unavailable,
  hasDates,
  guests,
  stay,
}: {
  accommodationId: string;
  room: RoomType;
  availability: RoomAvailability | undefined;
  loading: boolean;
  unavailable: boolean;
  hasDates: boolean;
  guests: number;
  stay: { checkIn: string; checkOut: string } | null;
}) {
  if (loading) {
    return (
      <div className="space-y-2" aria-hidden="true">
        <Skeleton className="h-8 w-28" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }
  if (unavailable) {
    return (
      <p className="text-sm text-slate">
        Price and availability can&rsquo;t be checked right now, so this room can&rsquo;t be
        reserved yet.
      </p>
    );
  }
  if (!hasDates || !availability) {
    return (
      <p className="text-sm text-slate">
        Add your dates to see whether {room.name.toLowerCase()} is free and its total price.
      </p>
    );
  }
  if (availability.status === 'exceeds-capacity') {
    return (
      <p className="text-sm text-ink">
        Sleeps up to {room.maxGuests}, so it does not fit {plural(guests, 'guest')}.
      </p>
    );
  }
  if (availability.status === 'sold-out' || !availability.price || !stay) {
    return (
      <p className="text-sm font-medium text-critical">
        Not available on every night of these dates.
      </p>
    );
  }
  const price = availability.price;
  return (
    <div className="flex flex-col gap-2">
      <div>
        <p className="tabular">
          <span className="display-tight text-3xl font-bold text-canal">
            {money(price.totalCents)}
          </span>{' '}
          <span className="text-sm text-slate">total</span>
        </p>
        <p className="text-sm text-slate">
          {plural(price.nightCount, 'night')}, {plural(guests, 'guest')}, taxes and fees included
        </p>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-canal underline-offset-4 hover:text-canal-strong hover:underline motion-safe:transition-colors">
          Price breakdown
        </summary>
        <PriceBreakdown
          price={price}
          className="mt-2"
          caption={`Price breakdown for ${room.name}`}
        />
      </details>
      <LinkButton
        as={Link}
        href={routes.book(accommodationId, room.id, { ...stay, guests })}
        fullWidth
        aria-label={`Reserve ${room.name} for ${money(price.totalCents)}`}
      >
        Reserve
      </LinkButton>
    </div>
  );
}

/** Pre-rendered room list (no dates known yet). */
export function StaticRoomList(props: Omit<RoomListProps, 'rooms' | 'guests' | 'dates'>) {
  return <RoomList {...props} rooms={null} dates={null} guests={2} />;
}
