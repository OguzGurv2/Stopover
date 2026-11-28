import type { Review } from '@stopover/contracts';
import reviewsJson from '../data/reviews.json' with { type: 'json' };

/** All synthetic reviews. A separate entry point so it can be loaded lazily (see `./search-catalog`). */
export const reviews: Review[] = reviewsJson as Review[];
