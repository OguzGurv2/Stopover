import { ServiceError, type Review } from '@stopover/contracts';
import type * as Engine from './engine';

export type DemoEngine = typeof Engine;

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

/** The business logic and search catalog: one lazy chunk, fetched on the first service call. */
export const loadEngine = memoRetry<DemoEngine>(() =>
  import('./engine').catch((error: unknown) => {
    throw unavailable('the stay catalog', error);
  }),
);

/** Reviews: a separate lazy chunk, only fetched by `getStay`. */
export const loadReviews = memoRetry<Review[]>(() =>
  import('@stopover/fixtures/reviews').then(
    (module) => module.reviews,
    (error: unknown) => {
      throw unavailable('reviews', error);
    },
  ),
);
