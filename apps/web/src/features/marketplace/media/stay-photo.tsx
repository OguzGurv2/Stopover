'use client';

import { cx } from '@stopover/ui';
import Image from 'next/image';
import { useState } from 'react';
import type { FacadeInput } from '../illustration/facade';
import { StayIllustration } from '../illustration/stay-illustration';
import type { StockPhoto } from './photos';
import { photoSource } from './unsplash-loader';

export type PhotoAspect = '4:3' | '3:2' | '1:1';

export interface StayPhotoProps {
  stay: FacadeInput;
  photo: StockPhoto;
  /** Aspect ratio of the frame; the CDN crop matches it. */
  aspect?: PhotoAspect;
  /**
   * The `sizes` attribute: how wide the frame is at each breakpoint. Prefer px values for
   * small frames: with any `vw` entry next/image leaves widths under 640 out of the srcset.
   */
  sizes: string;
  /** Above the fold: load eagerly with high fetch priority. */
  priority?: boolean;
  /** Empty when a name or caption next to the photo already says what it is. */
  alt?: string;
  className?: string;
}

type LoadState = 'loading' | 'loaded' | 'failed';

const ASPECT_CLASS: Record<PhotoAspect, string> = {
  '4:3': 'aspect-[4/3]',
  '3:2': 'aspect-[3/2]',
  '1:1': 'aspect-square',
};

/**
 * A stock room photo in a fixed-ratio frame, with the stay's facade drawing underneath.
 * The drawing is what shows while the photo loads, and what stays when the image CDN cannot be
 * reached (offline, blocked, outage): the page never shows a broken image or an empty box.
 */
export function StayPhoto({
  stay,
  photo,
  aspect = '4:3',
  sizes,
  priority = false,
  alt = '',
  className,
}: StayPhotoProps) {
  const [state, setState] = useState<LoadState>('loading');
  // The frame reserves its space up front (no layout shift). Callers may set their own aspect
  // classes, e.g. square on phones and 4:3 from a breakpoint.
  const frame = className?.includes('aspect-') ? className : cx(ASPECT_CLASS[aspect], className);
  return (
    <div data-photo-state={state} className={cx('relative overflow-hidden bg-mist', frame)}>
      <StayIllustration stay={stay} className="absolute inset-0 size-full" />
      {state === 'failed' ? null : (
        <Image
          src={photoSource(photo.imageBaseUrl, aspect)}
          alt={alt}
          fill
          sizes={sizes}
          quality={68}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          onLoad={() => setState('loaded')}
          onError={() => setState('failed')}
          // No fade-in: the photo paints over the drawing once decoded, which also works
          // before (or without) JavaScript.
          className="object-cover"
        />
      )}
    </div>
  );
}

/** "Photo: Name / Unsplash", linked to the photo's page, as the Unsplash guidelines ask. */
export function PhotoCredit({ photo, className }: { photo: StockPhoto; className?: string }) {
  return (
    <a
      href={photo.pageUrl}
      rel="noopener noreferrer"
      target="_blank"
      className={cx(
        'inline-flex min-h-6 items-center underline-offset-2 hover:text-ink hover:underline',
        className,
      )}
    >
      Photo: {photo.photographer} / Unsplash
    </a>
  );
}
