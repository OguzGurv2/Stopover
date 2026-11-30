'use client';

import { ServiceError, type Reservation } from '@stopover/contracts';
import { computeRefundCents } from '@stopover/domain';
import { Button, Dialog, InlineMessage, LinkButton, Skeleton } from '@stopover/ui';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CancellationTerms, cardPhoto, StayPhoto, type FacadeInput } from '@/features/marketplace';
import { bookingReference, formatDay, formatStayDates, money, plural } from '@/lib/format';
import { routes } from '@/lib/routes';
import {
  getParticipantId,
  isAbortError,
  usePlatform,
  useToday,
  useTrack,
  type StorageKind,
} from '@/platform';
import { refundSentence } from '../booking/cancellation-copy';
import { Ticket } from '../components/ticket';

export interface TripStay extends FacadeInput {
  neighbourhood: string;
  destinationName: string;
}

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; reservations: Reservation[] }
  | { status: 'error'; error: ServiceError };

function toServiceError(error: unknown): ServiceError {
  return ServiceError.is(error)
    ? error
    : new ServiceError('INTERNAL', 'Something went wrong', { cause: error });
}

/** Groups by what the guest can still do with each reservation. */
export function groupTrips(reservations: readonly Reservation[], today: string) {
  return {
    upcoming: reservations.filter((r) => r.status === 'confirmed' && r.checkIn > today),
    current: reservations.filter(
      (r) => r.status === 'confirmed' && r.checkIn <= today && r.checkOut > today,
    ),
    past: reservations.filter((r) => r.status === 'confirmed' && r.checkOut <= today),
    cancelled: reservations.filter((r) => r.status === 'cancelled'),
  };
}

export function TripsPage({ stays }: { stays: Readonly<Record<string, TripStay>> }) {
  const platform = usePlatform();
  const services = platform.services;
  const today = useToday();
  const track = useTrack();
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [storage, setStorage] = useState<StorageKind | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cancelling, setCancelling] = useState<Reservation | null>(null);
  const [pending, setPending] = useState(false);
  const [cancelError, setCancelError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void platform.storageKind().then(setStorage);
  }, [platform]);

  useEffect(() => {
    const controller = new AbortController();
    services.reservations
      .listReservations({ participantId: getParticipantId() }, { signal: controller.signal })
      .then(
        (reservations) => setState({ status: 'ready', reservations }),
        (error: unknown) => {
          if (!isAbortError(error)) setState({ status: 'error', error: toServiceError(error) });
        },
      );
    return () => controller.abort();
  }, [services, attempt]);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  const confirmCancel = async () => {
    if (!cancelling || pending) return;
    setPending(true);
    setCancelError(null);
    try {
      const cancelled = await services.reservations.cancelReservation({
        reservationId: cancelling.id,
        participantId: getParticipantId(),
      });
      track({
        type: 'reservation_cancelled',
        properties: { reservationId: cancelled.id, refundCents: cancelled.refundCents ?? 0 },
      });
      setState((s) =>
        s.status === 'ready'
          ? {
              ...s,
              reservations: s.reservations.map((r) => (r.id === cancelled.id ? cancelled : r)),
            }
          : s,
      );
      setCancelling(null);
      setNotice(
        `Your stay at ${cancelled.accommodationName} is cancelled. ${
          (cancelled.refundCents ?? 0) > 0
            ? `${money(cancelled.refundCents ?? 0)} refunded (fictional).`
            : 'No refund was due.'
        } The room is available to book again.`,
      );
    } catch (error) {
      setCancelError(toServiceError(error));
    } finally {
      setPending(false);
    }
  };

  const groups = state.status === 'ready' && today ? groupTrips(state.reservations, today) : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="border-b border-rule pb-5">
        <h1 className="display-tight text-4xl font-bold text-ink sm:text-5xl">Your trips</h1>
        <p className="mt-2 max-w-[62ch] text-slate">
          {platform.mode === 'local'
            ? 'The local API stores your fictional reservations under the anonymous ID held in this browser.'
            : 'Reservations made in this browser. They are fictional and tied to an anonymous ID stored here, not to an account, so they do not follow you to another browser.'}
        </p>
      </header>

      {storage === 'memory' ? (
        <InlineMessage className="mt-4" tone="caution" title="Trips will not be kept">
          This browser does not allow the demo to store data, so reservations disappear when the
          page reloads.
        </InlineMessage>
      ) : null}

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="mt-4 focus:outline-none">
          <InlineMessage tone="positive" live="polite" title="Reservation cancelled">
            {notice}
          </InlineMessage>
        </div>
      ) : null}

      {state.status === 'loading' || (state.status === 'ready' && !today) ? (
        <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading trips">
          <Skeleton className="h-36 w-full rounded-panel" />
          <Skeleton className="h-36 w-full rounded-panel" />
        </div>
      ) : null}

      {state.status === 'error' ? (
        <InlineMessage
          className="mt-6"
          tone="critical"
          live="assertive"
          title="Your trips could not be loaded"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setState({ status: 'loading' });
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          }
        >
          {state.error.message}
        </InlineMessage>
      ) : null}

      {groups && state.status === 'ready' && state.reservations.length === 0 ? (
        <div className="mt-6 rounded-panel border border-rule border-t-4 border-t-brand-sky bg-paper px-5 py-6 sm:px-6">
          <h2 className="display-tight text-2xl text-ink">No trips yet</h2>
          <p className="mt-2 max-w-prose text-slate">
            When you reserve a stay, it shows up here with its dates, total and cancellation terms.
          </p>
          <LinkButton as={Link} href={routes.search()} className="mt-4">
            Search stays
          </LinkButton>
        </div>
      ) : null}

      {groups && today ? (
        <>
          <TripSection
            id="upcoming"
            title="Upcoming"
            reservations={groups.upcoming}
            stays={stays}
            today={today}
            onCancel={(r) => {
              setCancelError(null);
              setCancelling(r);
            }}
          />
          <TripSection
            id="current"
            title="Staying now"
            reservations={groups.current}
            stays={stays}
            today={today}
          />
          <TripSection
            id="past"
            title="Past"
            reservations={groups.past}
            stays={stays}
            today={today}
          />
          <TripSection
            id="cancelled"
            title="Cancelled"
            reservations={groups.cancelled}
            stays={stays}
            today={today}
          />
        </>
      ) : null}

      <Dialog
        open={cancelling !== null}
        onClose={() => {
          if (!pending) setCancelling(null);
        }}
        title={cancelling ? `Cancel your stay at ${cancelling.accommodationName}?` : 'Cancel'}
        description={
          cancelling && today
            ? `${formatStayDates(cancelling.checkIn, cancelling.checkOut)}, ${cancelling.roomTypeName}. ${refundSentence(
                computeRefundCents(cancelling, today),
                cancelling.price.totalCents,
              )}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)} disabled={pending}>
              Keep reservation
            </Button>
            <Button variant="danger" pending={pending} onClick={() => void confirmCancel()}>
              {pending ? 'Cancelling…' : 'Cancel reservation'}
            </Button>
          </>
        }
      >
        {cancelError ? (
          <InlineMessage tone="critical" live="assertive" title="The reservation was not cancelled">
            {cancelError.message}
          </InlineMessage>
        ) : null}
      </Dialog>
    </div>
  );
}

function TripSection({
  id,
  title,
  reservations,
  stays,
  today,
  onCancel,
}: {
  id: string;
  title: string;
  reservations: readonly Reservation[];
  stays: Readonly<Record<string, TripStay>>;
  today: string;
  onCancel?: (reservation: Reservation) => void;
}) {
  if (reservations.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-6 sm:mt-8">
      <h2 id={`${id}-heading`} className="display-tight text-3xl font-bold text-ink">
        {title} <span className="tabular text-xl text-slate">({reservations.length})</span>
      </h2>
      <ul className="mt-3 space-y-4">
        {reservations.map((reservation) => (
          <li key={reservation.id}>
            <TripTicket
              reservation={reservation}
              stay={stays[reservation.accommodationId]}
              today={today}
              onCancel={onCancel}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TripTicket({
  reservation,
  stay,
  today,
  onCancel,
}: {
  reservation: Reservation;
  stay: TripStay | undefined;
  today: string;
  onCancel?: (reservation: Reservation) => void;
}) {
  const cancelled = reservation.status === 'cancelled';
  const headingId = `trip-${reservation.id}`;
  return (
    <Ticket
      muted={cancelled}
      labelledBy={headingId}
      main={
        <div className="flex gap-3 sm:gap-4">
          {stay ? (
            <StayPhoto
              stay={stay}
              photo={cardPhoto(stay)}
              sizes="128px"
              className={`aspect-[4/3] w-24 shrink-0 self-start rounded-plate sm:w-32 ${cancelled ? 'opacity-60 grayscale' : ''}`}
            />
          ) : null}
          <div className="min-w-0">
            <h3 id={headingId} className="display-tight text-2xl text-ink">
              <Link
                href={routes.stay(reservation.accommodationId)}
                className="underline-offset-4 hover:text-canal hover:underline motion-safe:transition-colors"
              >
                {reservation.accommodationName}
              </Link>
            </h3>
            {stay ? (
              <p className="text-sm text-slate">
                {stay.neighbourhood}, {stay.destinationName}
              </p>
            ) : null}
            <p className="mt-2 text-sm font-medium text-ink">
              {formatStayDates(reservation.checkIn, reservation.checkOut)}
            </p>
            <p className="text-sm text-ink">
              {reservation.roomTypeName}, {plural(reservation.price.nightCount, 'night')},{' '}
              {plural(reservation.guests, 'guest')}
            </p>
            <p className="mt-2 text-xs text-slate">
              Reference{' '}
              <span className="tabular font-medium">{bookingReference(reservation.id)}</span>
            </p>
          </div>
        </div>
      }
      stub={
        <div className="flex h-full flex-col gap-2">
          <div>
            <p className="text-sm text-slate">{cancelled ? 'Was' : 'Total'}</p>
            <p
              className={`display-tight tabular text-3xl font-bold ${cancelled ? 'text-slate line-through' : 'text-canal'}`}
            >
              {money(reservation.price.totalCents)}
            </p>
          </div>
          {cancelled ? (
            <p className="text-sm text-ink">
              Cancelled
              {reservation.cancelledAt
                ? ` on ${formatDay(reservation.cancelledAt.slice(0, 10))}`
                : ''}
              .{' '}
              {(reservation.refundCents ?? 0) > 0
                ? `Refunded ${money(reservation.refundCents ?? 0)}.`
                : 'No refund.'}
            </p>
          ) : (
            <CancellationTerms
              policy={reservation.cancellationPolicy}
              freeUntil={reservation.freeCancellationUntil}
            />
          )}
          {onCancel && !cancelled && reservation.checkIn > today ? (
            <Button
              variant="danger"
              size="sm"
              className="mt-auto self-start"
              onClick={() => onCancel(reservation)}
              aria-label={`Cancel reservation at ${reservation.accommodationName}`}
            >
              Cancel reservation
            </Button>
          ) : null}
        </div>
      }
    />
  );
}
