'use client';

import {
  parseSearchParams,
  priceChangedDetailsSchema,
  ServiceError,
  type AvailabilityResponse,
  type CancellationPolicy,
  type PriceBreakdown as Price,
  type Reservation,
  type RoomType,
} from '@stopover/contracts';
import { nightsBetween, validateStayDates } from '@stopover/domain';
import {
  Button,
  ErrorSummary,
  IconArrowLeft,
  IconInfo,
  InlineMessage,
  LinkButton,
  Skeleton,
} from '@stopover/ui';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  CancellationTerms,
  cardPhoto,
  PriceBreakdown,
  StayPhoto,
  type FacadeInput,
} from '@/features/marketplace';
import { bookingReference, formatLongDate, formatStayDates, money, plural } from '@/lib/format';
import { BOOKING_PARAM, routes } from '@/lib/routes';
import {
  CALL_POLICIES,
  getParticipantId,
  isAbortError,
  randomUuid,
  RETRY_DEFAULTS,
  usePlatform,
  useToday,
  useTrack,
} from '@/platform';
import { Ticket } from '../components/ticket';
import { cancellationExplanation } from './cancellation-copy';

export interface BookingStay extends FacadeInput {
  starRating: number | null;
  neighbourhood: string;
  destinationName: string;
  checkInFrom: string;
  checkOutUntil: string;
  cancellationPolicy: CancellationPolicy;
}

export interface BookingFlowProps {
  stay: BookingStay;
  roomTypes: readonly RoomType[];
}

interface Request {
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  guests: number;
}

type Phase =
  | { kind: 'checking' }
  | { kind: 'invalid'; messages: string[] }
  | { kind: 'unavailable'; message: string }
  | { kind: 'load-error'; error: ServiceError }
  | { kind: 'review'; availability: AvailabilityResponse; price: Price }
  | { kind: 'confirmed'; reservation: Reservation };

type SubmitError =
  | { kind: 'price-changed'; previous: number; price: Price }
  | { kind: 'gone'; message: string }
  | { kind: 'retryable'; message: string }
  /** No answer in time: the reservation may or may not exist. */
  | { kind: 'uncertain' }
  | { kind: 'failed'; messages: { fieldId?: string; message: string }[] };

/** What the guest waited through before "no answer", from the platform's policy. */
const BOOKING_ATTEMPTS = RETRY_DEFAULTS.maxRetries + 1;
const BOOKING_DEADLINE_S =
  (CALL_POLICIES['reservations.createReservation']?.deadlineMs ?? 0) / 1000;

function toServiceError(error: unknown): ServiceError {
  return ServiceError.is(error)
    ? error
    : new ServiceError('INTERNAL', 'Something went wrong', { cause: error });
}

/**
 * Review and confirm one reservation: room → price and terms → confirm.
 *
 * Idempotency: one key per booking attempt, created on the first confirm and reused for every
 * retry of that same attempt (after a timeout or outage), so a retry can never book twice.
 * Accepting a changed price is a new attempt with a new key, because the payload changed.
 *
 * Timeouts: the platform already retried with the same key. If there is still no answer, the
 * reservation may or may not have been saved, and the page says exactly that. "Check and
 * finish" sends the same request again: it returns the saved reservation, or makes it once.
 * The confirmation then says it came after a timeout.
 */
export function BookingFlow({ stay, roomTypes }: BookingFlowProps) {
  const params = useSearchParams();
  const { services, mode } = usePlatform();
  const today = useToday();
  const track = useTrack();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<
    { key: string; response: AvailabilityResponse } | { key: string; error: ServiceError } | null
  >(null);
  /** A newer total reported by PRICE_CHANGED, for the request it belongs to. */
  const [repriced, setRepriced] = useState<{ key: string; price: Price } | null>(null);
  const [confirmed, setConfirmed] = useState<Reservation | null>(null);
  /** The confirmed reservation came back only after an earlier TIMEOUT of the same attempt. */
  const [afterTimeout, setAfterTimeout] = useState(false);
  const attemptKey = useRef<string | null>(null);
  const timedOut = useRef(false);
  const confirmedHeading = useRef<HTMLHeadingElement>(null);

  const roomTypeId = params.get(BOOKING_PARAM.room) ?? '';
  const { query } = parseSearchParams(params.toString());
  const room = roomTypes.find((r) => r.id === roomTypeId);
  const request: Request | null =
    room && query.checkIn && query.checkOut
      ? {
          roomTypeId: room.id,
          checkIn: query.checkIn,
          checkOut: query.checkOut,
          guests: query.guests,
        }
      : null;
  const stayBackHref = routes.stay(stay.id, {
    checkIn: query.checkIn,
    checkOut: query.checkOut,
    guests: query.guests,
  });

  // Problems visible from the link alone are worked out during render, without a request.
  const problem = ((): Phase | null => {
    if (!room) return { kind: 'invalid', messages: ['Choose a room on the stay page first.'] };
    if (!request) {
      return { kind: 'invalid', messages: ['Choose your check-in and check-out dates first.'] };
    }
    if (!today) return null;
    const issues = validateStayDates(request, { today });
    if (issues.length > 0) return { kind: 'invalid', messages: issues.map((i) => i.message) };
    if (request.guests > room.maxGuests) {
      return {
        kind: 'unavailable',
        message: `${room.name} sleeps up to ${room.maxGuests}, so it cannot be booked for ${plural(request.guests, 'guest')}.`,
      };
    }
    return null;
  })();
  const requestKey =
    problem === null && today && request
      ? [request.roomTypeId, request.checkIn, request.checkOut, request.guests, attempt].join('|')
      : null;

  useEffect(() => {
    if (requestKey === null) return;
    const [roomId = '', checkIn = '', checkOut = '', guestsText = '2'] = requestKey.split('|');
    const controller = new AbortController();
    services.marketplace
      .checkAvailability(
        {
          accommodationId: stay.id,
          roomTypeId: roomId,
          checkIn,
          checkOut,
          guests: Number(guestsText),
        },
        { signal: controller.signal },
      )
      .then(
        (response) => setResult({ key: requestKey, response }),
        (error: unknown) => {
          if (!isAbortError(error)) setResult({ key: requestKey, error: toServiceError(error) });
        },
      );
    return () => controller.abort();
  }, [services, stay.id, requestKey]);

  const phase = ((): Phase => {
    if (confirmed) return { kind: 'confirmed', reservation: confirmed };
    if (problem) return problem;
    if (requestKey === null || result?.key !== requestKey) return { kind: 'checking' };
    if ('error' in result) return { kind: 'load-error', error: result.error };
    const answer = result.response.rooms[0];
    if (!answer || answer.status !== 'available' || !answer.price) {
      return {
        kind: 'unavailable',
        message: `${room?.name ?? 'This room'} is not available on every night of these dates.`,
      };
    }
    const price = repriced?.key === requestKey ? repriced.price : answer.price;
    return { kind: 'review', availability: result.response, price };
  })();

  useEffect(() => {
    if (phase.kind === 'confirmed') confirmedHeading.current?.focus();
  }, [phase.kind]);

  const confirm = async () => {
    if (phase.kind !== 'review' || !request || submitting) return;
    attemptKey.current ??= randomUuid();
    setSubmitting(true);
    // An unanswered attempt stays on screen while it is checked again.
    setSubmitError((previous) => (previous?.kind === 'uncertain' ? previous : null));
    try {
      const reservation = await services.reservations.createReservation(
        {
          participantId: getParticipantId(),
          accommodationId: stay.id,
          roomTypeId: request.roomTypeId,
          checkIn: request.checkIn,
          checkOut: request.checkOut,
          guests: request.guests,
          expectedTotalCents: phase.price.totalCents,
        },
        { idempotencyKey: attemptKey.current },
      );
      track({
        type: 'reservation_created',
        properties: {
          reservationId: reservation.id,
          accommodationId: reservation.accommodationId,
          roomTypeId: reservation.roomTypeId,
          nightCount: reservation.price.nightCount,
          totalCents: reservation.price.totalCents,
        },
      });
      attemptKey.current = null;
      setAfterTimeout(timedOut.current);
      timedOut.current = false;
      setConfirmed(reservation);
    } catch (raw) {
      const error = toServiceError(raw);
      switch (error.code) {
        case 'PRICE_CHANGED': {
          const details = priceChangedDetailsSchema.safeParse(error.details);
          if (details.success) {
            attemptKey.current = null; // the guest must confirm a different payload
            timedOut.current = false;
            setSubmitError({
              kind: 'price-changed',
              previous: phase.price.totalCents,
              price: details.data.price,
            });
            if (requestKey) setRepriced({ key: requestKey, price: details.data.price });
          } else {
            setSubmitError({ kind: 'failed', messages: [{ message: error.message }] });
          }
          break;
        }
        case 'NOT_AVAILABLE':
        case 'RESERVATION_CONFLICT':
          setSubmitError({
            kind: 'gone',
            message:
              error.code === 'RESERVATION_CONFLICT'
                ? 'Someone else reserved the last unit of this room for some of your dates while you were confirming.'
                : 'This room is no longer available on every night of your dates.',
          });
          break;
        case 'TIMEOUT':
          // Keep the key. The request may have been saved without the answer reaching us.
          timedOut.current = true;
          setSubmitError({ kind: 'uncertain' });
          break;
        case 'UNAVAILABLE':
          // Keep the key: retrying the same attempt is safe and cannot book twice.
          setSubmitError({ kind: 'retryable', message: error.message });
          break;
        case 'VALIDATION_FAILED': {
          const issues =
            (error.details?.issues as { path: string; message: string }[] | undefined) ?? [];
          setSubmitError({
            kind: 'failed',
            messages:
              issues.length > 0
                ? issues.map((i) => ({ message: i.message }))
                : [{ message: error.message }],
          });
          break;
        }
        default:
          setSubmitError({ kind: 'failed', messages: [{ message: error.message }] });
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (phase.kind === 'confirmed') {
    return (
      <Confirmation
        reservation={phase.reservation}
        stay={stay}
        headingRef={confirmedHeading}
        afterTimeout={afterTimeout}
        localMode={mode === 'local'}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <Link
        href={stayBackHref}
        className="group inline-flex items-center gap-1.5 text-sm font-medium text-canal underline-offset-4 hover:text-canal-strong hover:underline motion-safe:transition-colors"
      >
        <IconArrowLeft
          size={16}
          className="shrink-0 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"
        />
        Back to {stay.name}
      </Link>
      <h1 className="display-tight mt-3 text-4xl font-bold text-ink sm:text-5xl">
        Review and reserve
      </h1>
      <p className="mt-2 max-w-[60ch] text-slate">
        Check the room, dates, price and cancellation terms. Nothing is reserved until you confirm.
      </p>

      {phase.kind === 'invalid' ? (
        <div className="mt-6">
          <ErrorSummary
            title="This booking link is incomplete"
            errors={phase.messages.map((message) => ({ message }))}
          >
            <Link href={stayBackHref} className="font-medium text-canal underline">
              Choose a room and dates on the stay page
            </Link>
          </ErrorSummary>
        </div>
      ) : null}

      {phase.kind === 'unavailable' ? (
        <InlineMessage
          className="mt-6"
          tone="caution"
          title="This room cannot be reserved"
          action={
            <LinkButton as={Link} href={stayBackHref} variant="secondary" size="sm">
              See other rooms
            </LinkButton>
          }
        >
          {phase.message}
        </InlineMessage>
      ) : null}

      {phase.kind === 'load-error' ? (
        <InlineMessage
          className="mt-6"
          tone="critical"
          live="assertive"
          title="The price could not be checked"
          action={
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          }
        >
          {phase.error.message}
        </InlineMessage>
      ) : null}

      {(phase.kind === 'checking' || phase.kind === 'review') && room && request ? (
        <div className="mt-6 grid gap-5 border-t border-rule pt-5 md:grid-cols-[minmax(0,1fr)_18rem] md:gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
          <div className="min-w-0 space-y-5">
            <section
              aria-labelledby="your-stay"
              className="rounded-panel border border-rule bg-paper p-4 sm:p-5"
            >
              <h2 id="your-stay" className="sr-only">
                Your stay
              </h2>
              <div className="flex gap-3 sm:gap-4">
                <StayPhoto
                  stay={stay}
                  photo={cardPhoto(stay)}
                  sizes="144px"
                  priority
                  className="aspect-[4/3] w-28 shrink-0 self-start rounded-plate sm:w-36"
                />
                <div className="min-w-0">
                  <p className="display-tight text-2xl font-bold text-ink">{stay.name}</p>
                  <p className="text-sm text-slate">
                    {stay.neighbourhood}, {stay.destinationName}
                  </p>
                  <p className="mt-2 font-medium text-ink">{room.name}</p>
                  <p className="text-sm text-slate">
                    {room.bedConfiguration}, {room.sizeSqm} m², sleeps {room.maxGuests}
                  </p>
                </div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 border-t border-rule pt-4 text-sm sm:gap-x-5">
                <div>
                  <dt className="text-slate">Check-in</dt>
                  <dd className="font-medium text-ink">
                    {formatLongDate(request.checkIn)}, from {stay.checkInFrom}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate">Check-out</dt>
                  <dd className="font-medium text-ink">
                    {formatLongDate(request.checkOut)}, until {stay.checkOutUntil}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate">Length of stay</dt>
                  <dd className="font-medium text-ink">
                    {plural(nightsBetween(request.checkIn, request.checkOut), 'night')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate">Guests</dt>
                  <dd className="font-medium text-ink">{plural(request.guests, 'guest')}</dd>
                </div>
              </dl>
            </section>

            <section
              aria-labelledby="cancellation-heading"
              className="rounded-panel border border-rule bg-paper p-4 sm:p-5"
            >
              <h2 id="cancellation-heading" className="display-tight text-2xl text-ink">
                Cancellation
              </h2>
              {phase.kind === 'review' ? (
                <>
                  <CancellationTerms
                    policy={stay.cancellationPolicy}
                    freeUntil={phase.availability.freeCancellationUntil}
                    className="mt-2"
                  />
                  <p className="mt-2 max-w-[60ch] text-sm text-ink">
                    {cancellationExplanation(
                      stay.cancellationPolicy,
                      phase.availability.freeCancellationUntil,
                      phase.price.totalCents,
                    )}
                  </p>
                </>
              ) : (
                <Skeleton className="mt-2 h-5 w-2/3" />
              )}
            </section>

            <section
              aria-labelledby="no-details-heading"
              className="flex gap-3 rounded-panel bg-brand-sky/40 p-4"
            >
              <IconInfo size={20} className="mt-0.5 shrink-0 text-canal" />
              <div>
                <h2 id="no-details-heading" className="font-bold text-ink">
                  No name, email or card needed
                </h2>
                <p className="mt-1 text-sm text-ink">
                  This is a demo with fictional stays: nothing is charged and no personal details
                  are collected. The reservation is saved{' '}
                  {mode === 'local' ? 'by the local API' : 'in this browser'} under an anonymous ID.
                </p>
              </div>
            </section>
          </div>

          <aside aria-labelledby="price-heading" className="lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-panel border border-rule border-t-4 border-t-brand-sky bg-paper p-4 sm:p-5">
              <h2 id="price-heading" className="display-tight text-2xl text-ink">
                Price for your stay
              </h2>
              {phase.kind === 'review' ? (
                <PriceBreakdown
                  price={phase.price}
                  showNights
                  className="mt-3 [&_tfoot_td]:text-3xl [&_tfoot_td]:font-bold [&_tfoot_td]:text-canal"
                  caption="Price for your stay"
                />
              ) : (
                <div className="mt-3 space-y-2" aria-hidden="true">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-8 w-1/2" />
                </div>
              )}

              <div aria-live="polite" className="mt-4 space-y-3 empty:hidden">
                {submitError?.kind === 'price-changed' ? (
                  <InlineMessage tone="caution" title="The total has changed">
                    It was {money(submitError.previous)} when you opened this page and is now{' '}
                    {money(submitError.price.totalCents)}. The breakdown above shows the new price.
                    Confirm again to reserve at the new total.
                  </InlineMessage>
                ) : null}
                {submitError?.kind === 'retryable' ? (
                  <InlineMessage tone="critical" title="The reservation was not confirmed">
                    {submitError.message} Trying again is safe: it reuses the same request, so you
                    cannot end up with two reservations.
                  </InlineMessage>
                ) : null}
                {submitError?.kind === 'uncertain' ? (
                  <InlineMessage
                    tone="caution"
                    title="No answer yet: your reservation may be saved"
                  >
                    <p>
                      We sent your request {BOOKING_ATTEMPTS} times and waited {BOOKING_DEADLINE_S}{' '}
                      seconds each time without an answer, so we cannot tell whether it went
                      through.
                    </p>
                    <p className="mt-1">
                      Checking again sends the same request. If the reservation was saved, you get
                      it back; if not, it is made now. Either way you end up with one reservation,
                      never two.
                    </p>
                  </InlineMessage>
                ) : null}
              </div>
              {submitError?.kind === 'gone' || submitError?.kind === 'failed' ? (
                <div className="mt-4">
                  <ErrorSummary
                    title="The room could not be reserved"
                    errors={
                      submitError.kind === 'gone'
                        ? [{ message: submitError.message }]
                        : submitError.messages
                    }
                  >
                    <Link href={stayBackHref} className="font-medium text-canal underline">
                      Choose another room or other dates
                    </Link>
                  </ErrorSummary>
                </div>
              ) : null}

              {submitError?.kind === 'gone' ? null : (
                <Button
                  className="mt-4"
                  size="lg"
                  fullWidth
                  pending={submitting || phase.kind !== 'review'}
                  onClick={() => void confirm()}
                >
                  {submitting
                    ? submitError?.kind === 'uncertain'
                      ? 'Checking…'
                      : 'Reserving…'
                    : submitError?.kind === 'retryable'
                      ? 'Try again'
                      : submitError?.kind === 'uncertain'
                        ? 'Check and finish reservation'
                        : phase.kind === 'review'
                          ? `Confirm reservation, ${money(phase.price.totalCents)}`
                          : 'Checking the price…'}
                </Button>
              )}
              <p className="mt-2 text-center text-xs text-slate">
                Fictional booking. Nothing is charged.
              </p>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function Confirmation({
  reservation,
  stay,
  headingRef,
  afterTimeout,
  localMode,
}: {
  reservation: Reservation;
  stay: BookingStay;
  headingRef: RefObject<HTMLHeadingElement | null>;
  afterTimeout: boolean;
  localMode: boolean;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="rounded-panel border border-rule border-l-4 border-l-positive bg-paper p-4 sm:p-6">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="display-tight text-4xl font-bold text-ink focus:outline-none sm:text-5xl"
        >
          Reserved
        </h1>
        <p className="mt-2 max-w-[60ch] text-slate">
          Booking reference{' '}
          <span className="tabular font-bold text-ink">{bookingReference(reservation.id)}</span>. It
          is saved {localMode ? 'by the local API' : 'in this browser'} and listed under your trips.
        </p>
      </header>
      {afterTimeout ? (
        <InlineMessage className="mt-4" tone="info" title="Confirmed after a timeout">
          The earlier answers did not arrive in time, so the same request was sent again with the
          same reference. It returned this reservation: you have one, not two.
        </InlineMessage>
      ) : null}
      <Ticket
        className="mt-6"
        labelledBy="confirmed-stay"
        main={
          <div className="flex gap-3 sm:gap-4">
            <StayPhoto
              stay={stay}
              photo={cardPhoto(stay)}
              sizes="128px"
              className="aspect-[4/3] w-24 shrink-0 self-start rounded-plate sm:w-32"
            />
            <div className="min-w-0">
              <h2 id="confirmed-stay" className="display-tight text-2xl font-bold text-ink">
                {reservation.accommodationName}
              </h2>
              <p className="text-sm text-slate">{reservation.roomTypeName}</p>
              <p className="mt-2 text-sm font-medium text-ink">
                {formatStayDates(reservation.checkIn, reservation.checkOut)}
              </p>
              <p className="text-sm text-ink">
                {plural(reservation.price.nightCount, 'night')},{' '}
                {plural(reservation.guests, 'guest')}
              </p>
            </div>
          </div>
        }
        stub={
          <div>
            <p className="text-sm text-slate">Total</p>
            <p className="display-tight tabular text-3xl font-bold text-canal">
              {money(reservation.price.totalCents)}
            </p>
            <CancellationTerms
              policy={reservation.cancellationPolicy}
              freeUntil={reservation.freeCancellationUntil}
              className="mt-2"
            />
          </div>
        }
      />
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <LinkButton as={Link} href={routes.trips()}>
          View your trips
        </LinkButton>
        <LinkButton as={Link} href={routes.search()} variant="secondary">
          Search more stays
        </LinkButton>
      </div>
    </div>
  );
}
