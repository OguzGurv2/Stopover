import { cx } from '@stopover/ui';
import type { FacadeInput } from '../illustration/facade';
import { StayIllustration } from '../illustration/stay-illustration';
import { galleryPhotos } from '../media/photos';
import { PhotoCredit, StayPhoto } from '../media/stay-photo';

/**
 * Stock photos of the kind of room (3 or 4) and the drawing of the building, as one block:
 * a large first photo and a strip of equal tiles under it, with the credits below. Labelled as
 * stock photography, because the property itself is fictional.
 */
export function StayGallery({ stay }: { stay: FacadeInput }) {
  const photos = galleryPhotos(stay);
  const [hero, ...rest] = photos;
  const tiles = rest.length + 1; // the photos after the first, plus the drawing
  return (
    <section aria-labelledby="gallery-heading">
      <h2 id="gallery-heading" className="sr-only">
        Photos and drawing
      </h2>
      <div className="overflow-hidden rounded-panel border border-rule bg-paper">
        {hero ? (
          <StayPhoto
            stay={stay}
            photo={hero}
            alt={`${hero.alt} (stock photo)`}
            sizes="(min-width: 1024px) 600px, (min-width: 640px) 90vw, 100vw"
            priority
          />
        ) : null}
        <ul className={cx('mt-1 grid gap-1', tiles === 4 ? 'grid-cols-4' : 'grid-cols-3')}>
          {rest.map((photo) => (
            <li key={photo.id}>
              <StayPhoto
                stay={stay}
                photo={photo}
                alt={`${photo.alt} (stock photo)`}
                sizes="(min-width: 1024px) 150px, 25vw"
              />
            </li>
          ))}
          <li className="relative">
            <StayIllustration
              stay={stay}
              decorative={false}
              className="block aspect-[4/3] w-full bg-mist"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-1 left-1 rounded-plate bg-paper/90 px-1.5 py-0.5 text-xs text-ink"
            >
              The building
            </span>
          </li>
        </ul>
      </div>
      <div className="mt-2 text-xs leading-relaxed text-slate">
        <p>
          Room photos are Unsplash stock images: they show the kind of room, not this property,
          which is fictional. The building drawing is an original illustration.
        </p>
        <ul className="mt-1 flex flex-wrap gap-x-4">
          {photos.map((photo) => (
            <li key={photo.id}>
              <PhotoCredit photo={photo} className="motion-safe:transition-colors" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
