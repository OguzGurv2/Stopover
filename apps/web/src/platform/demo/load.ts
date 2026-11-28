import { ServiceError, type Review } from '@stopover/contracts';

/**
 * Memoises an async loader but forgets a failure, so "Try again" after a dropped connection
 * re-requests the chunk instead of replaying the old rejection.
 */
export function memoRetry<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

function unavailable(what: string, cause: unknown): ServiceError {
  return new ServiceError(
    'UNAVAILABLE',
    `Could not load ${what}. Check your connection and try again.`,
    { cause },
  );
}

/** Reviews: a separate lazy chunk, only fetched by `getStay`. */
export const loadReviews = memoRetry<Review[]>(() =>
  import('@stopover/fixtures/reviews').then(
    (module) => module.reviews,
    (error: unknown) => {
      throw unavailable('reviews', error);
    },
  ),
);
