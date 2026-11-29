'use client';

import { ServiceError, type Review } from '@stopover/contracts';
import { Button, InlineMessage, Skeleton } from '@stopover/ui';
import { useEffect, useRef, useState } from 'react';
import { formatMonth, formatScore, plural } from '@/lib/format';
import { isAbortError, useServices } from '@/platform';

const FIRST_PAGE = 4;
const PAGE = 6;

const TRAVELLER: Record<Review['travellerType'], string> = {
  solo: 'travelling alone',
  couple: 'travelling as a couple',
  family: 'travelling with family',
  friends: 'travelling with friends',
  business: 'travelling for work',
};

type ReviewsState =
  | { status: 'waiting' }
  | { status: 'loading' }
  | { status: 'ready'; reviews: Review[] }
  | { status: 'error'; error: ServiceError };

/**
 * Reviews load lazily: their data is a separate chunk, requested only when this section gets
 * near the viewport (or immediately where IntersectionObserver is missing). If the review
 * service fails, the page degrades to everything but the reviews and says so.
 */
export function StayReviews({
  accommodationId,
  reviewCount,
}: {
  accommodationId: string;
  reviewCount: number;
}) {
  const services = useServices();
  const sentinel = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(FIRST_PAGE);
  const [attempt, setAttempt] = useState(0);
  // Without IntersectionObserver (old browsers, tests) load straight away.
  const [visible, setVisible] = useState(
    () => typeof window !== 'undefined' && typeof IntersectionObserver === 'undefined',
  );
  const [result, setResult] = useState<
    { attempt: number; reviews: Review[] } | { attempt: number; error: ServiceError } | null
  >(null);
  const firstNew = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || reviewCount === 0) return;
    const controller = new AbortController();
    services.marketplace.getStay(accommodationId, { signal: controller.signal }).then(
      (stay) => setResult({ attempt, reviews: stay.reviews }),
      (error: unknown) => {
        if (isAbortError(error)) return;
        setResult({
          attempt,
          error: ServiceError.is(error)
            ? error
            : new ServiceError('INTERNAL', 'Reviews could not be loaded'),
        });
      },
    );
    return () => controller.abort();
  }, [services, accommodationId, visible, reviewCount, attempt]);

  const state: ReviewsState = !visible
    ? { status: 'waiting' }
    : result?.attempt !== attempt
      ? { status: 'loading' }
      : 'reviews' in result
        ? { status: 'ready', reviews: result.reviews }
        : { status: 'error', error: result.error };

  if (reviewCount === 0) {
    return <p className="text-slate">No reviews yet. This stay has not been reviewed.</p>;
  }

  return (
    <div ref={sentinel}>
      {state.status === 'waiting' || state.status === 'loading' ? (
        <ul className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="Loading reviews">
          {Array.from({ length: Math.min(FIRST_PAGE, reviewCount) }, (_, i) => (
            <li key={i} className="space-y-2 rounded-panel border border-rule bg-paper p-4">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </li>
          ))}
        </ul>
      ) : null}

      {state.status === 'error' ? (
        <InlineMessage
          tone="caution"
          title="Reviews are unavailable right now"
          live="polite"
          action={
            <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Load reviews again
            </Button>
          }
        >
          <p>
            The rest of this page works without them: room details, prices and reserving come from
            other services.
          </p>
          <p className="mt-1 text-sm text-slate">{state.error.message}</p>
        </InlineMessage>
      ) : null}

      {state.status === 'ready' ? (
        <>
          <ul className="grid gap-3 md:grid-cols-2">
            {state.reviews.slice(0, shown).map((review, index) => (
              <li
                key={review.id}
                ref={index === shown - PAGE ? firstNew : undefined}
                tabIndex={-1}
                className="rounded-panel border border-rule bg-paper p-4 focus:outline-none focus-visible:outline-3"
              >
                <article aria-labelledby={`review-${review.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <h3 id={`review-${review.id}`} className="font-bold text-ink">
                      {review.title}
                    </h3>
                    <span className="tabular shrink-0 rounded-plate border border-ink px-1.5 font-display text-base font-semibold">
                      <span className="sr-only">Score </span>
                      {formatScore(review.rating)}
                    </span>
                  </div>
                  <p className="mt-1 text-ink">{review.body}</p>
                  <p className="mt-2 text-sm text-slate">
                    {review.reviewerFirstName}, {TRAVELLER[review.travellerType]}. Stayed in{' '}
                    {formatMonth(review.stayedIn)}.
                  </p>
                </article>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <p className="text-sm text-slate">
              Showing {Math.min(shown, state.reviews.length)} of{' '}
              {plural(state.reviews.length, 'review')}, newest first. Reviews are fictional.
            </p>
            {shown < state.reviews.length ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setShown((n) => n + PAGE);
                  requestAnimationFrame(() => firstNew.current?.focus());
                }}
              >
                Show more reviews
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
