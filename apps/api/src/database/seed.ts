import { catalog } from '@stopover/fixtures';
import { createDatabaseClient } from './client.js';
import { topUpInventory } from './inventory.js';
import { bookingDate, sqlDate } from './settings.js';

const client = createDatabaseClient();
try {
  await client.$transaction(async (tx) => {
    await tx.destination.createMany({
      data: catalog.destinations.map((destination, position) => ({ ...destination, position })),
      skipDuplicates: true,
    });
    await tx.accommodation.createMany({
      data: catalog.accommodations.map((accommodation, position) => ({
        ...accommodation,
        position,
      })),
      skipDuplicates: true,
    });
    await tx.roomType.createMany({
      data: catalog.roomTypes.map((roomType, position) => ({ ...roomType, position })),
      skipDuplicates: true,
    });
    await tx.review.createMany({
      data: catalog.reviews.map((review, position) => ({
        ...review,
        position,
        publishedOn: sqlDate(review.publishedOn),
      })),
      skipDuplicates: true,
    });
  });
  await topUpInventory(client, catalog.roomTypes, bookingDate());
  console.log('Catalog and booking horizon seeded.');
} finally {
  await client.$disconnect();
}
