import { createRng, hashString } from '@stopover/domain';
import type { AmenityCode } from '@stopover/contracts';
import photosJson from './unsplash-photos.json';

/**
 * Room photos are Unsplash stock images, hotlinked from Unsplash's image CDN under the Unsplash
 * License. They illustrate the kind of room; they do not show the (fictional) properties, and
 * the UI says so. Every photo is credited in docs/credits.md.
 */
export type PhotoCategory = 'bedroom' | 'living' | 'bathroom' | 'kitchen';

export interface StockPhoto {
  id: string;
  category: PhotoCategory;
  photographer: string;
  pageUrl: string;
  imageBaseUrl: string;
  alt: string;
  license: string;
}

export const STOCK_PHOTOS = photosJson as StockPhoto[];

const byCategory = (category: PhotoCategory) => STOCK_PHOTOS.filter((p) => p.category === category);
const BEDROOMS = byCategory('bedroom');
const LIVING = byCategory('living');
const BATHROOMS = byCategory('bathroom');
const KITCHENS = byCategory('kitchen');
/** Card photos: rooms a guest would sleep or sit in. */
const CARD_POOL = [...BEDROOMS, ...LIVING];

/**
 * Position of a stay within its destination, from the catalog id ("lis-007" → 6). The catalog
 * generator numbers each city's stays from 001, so ids are a stable source for this; anything
 * else falls back to a hash.
 */
function ordinal(stayId: string): number {
  const match = /-(\d+)$/.exec(stayId);
  return match ? Number(match[1]) - 1 : hashString(stayId);
}

function shuffled<T>(items: readonly T[], seed: string): T[] {
  return createRng(`photos:${seed}`).shuffle(items);
}

/**
 * The card photo. Each destination gets its own shuffled order of the bedroom and living-room
 * photos and its stays take them in id order, so no two stays in the same city share a card
 * photo (there are more photos than stays per city).
 */
export function cardPhoto(stay: { id: string; destinationId: string }): StockPhoto {
  const order = shuffled(CARD_POOL, stay.destinationId);
  return order[ordinal(stay.id) % order.length]!;
}

function pick(pool: readonly StockPhoto[], seed: string, avoid: ReadonlySet<string>): StockPhoto {
  const order = shuffled(pool, seed);
  return order.find((p) => !avoid.has(p.id)) ?? order[0]!;
}

/**
 * Stay gallery, 3 or 4 photos: the card photo first, a room of the other kind (bedroom or
 * living room), a bathroom, and a kitchen only if the stay lists one.
 */
export function galleryPhotos(stay: {
  id: string;
  destinationId: string;
  amenities: readonly AmenityCode[];
}): StockPhoto[] {
  const first = cardPhoto(stay);
  const used = new Set([first.id]);
  const second = pick(first.category === 'bedroom' ? LIVING : BEDROOMS, `${stay.id}:second`, used);
  used.add(second.id);
  const gallery = [first, second, pick(BATHROOMS, `${stay.id}:bathroom`, used)];
  if (stay.amenities.includes('kitchen')) gallery.push(pick(KITCHENS, `${stay.id}:kitchen`, used));
  return gallery;
}

/** One bedroom photo per room type, all different within the stay where possible. */
export function roomPhotos(
  stay: { id: string; destinationId: string },
  roomTypeIds: readonly string[],
): Record<string, StockPhoto> {
  const card = cardPhoto(stay);
  const order = shuffled(
    BEDROOMS.filter((p) => p.id !== card.id),
    `${stay.id}:rooms`,
  );
  return Object.fromEntries(roomTypeIds.map((id, i) => [id, order[i % order.length]!]));
}
