import { catalogSchema, type Catalog } from '@stopover/contracts';
import type { PrismaClient } from './generated/client.js';
import { isoDate } from './settings.js';

export async function readCatalog(client: PrismaClient): Promise<Catalog> {
  const orderBy = { position: 'asc' } as const;
  const [destinations, accommodations, roomTypes, reviews] = await client.$transaction(
    [
      client.destination.findMany({ orderBy, omit: { position: true, searchVersion: true } }),
      client.accommodation.findMany({ orderBy, omit: { position: true } }),
      client.roomType.findMany({ orderBy, omit: { position: true } }),
      client.review.findMany({ orderBy, omit: { position: true } }),
    ],
    { isolationLevel: 'RepeatableRead' },
  );
  return catalogSchema.parse({
    destinations,
    accommodations,
    roomTypes,
    reviews: reviews.map((review) => ({ ...review, publishedOn: isoDate(review.publishedOn) })),
  });
}
