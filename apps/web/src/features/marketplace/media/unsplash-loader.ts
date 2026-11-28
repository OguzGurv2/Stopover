import type { ImageLoaderProps } from 'next/image';

/**
 * next/image loader for Unsplash's imgix CDN, so the static export needs no image server.
 * `src` is a photo's base URL, optionally with `ar=W:H`; the loader turns that into an explicit
 * height so every crop has exactly the aspect ratio its frame reserves (no layout shift, no
 * surprise framing).
 */
export default function unsplashLoader({ src, width, quality }: ImageLoaderProps): string {
  const url = new URL(src);
  const ratio = url.searchParams.get('ar');
  url.searchParams.delete('ar');
  url.searchParams.set('auto', 'format');
  url.searchParams.set('fit', 'crop');
  url.searchParams.set('w', String(width));
  if (ratio) {
    const [w, h] = ratio.split(':').map(Number);
    if (w && h) url.searchParams.set('h', String(Math.round((width * h) / w)));
  }
  url.searchParams.set('q', String(quality ?? 70));
  return url.toString();
}

/** The `src` to hand to next/image for a photo in a frame of the given aspect ratio. */
export function photoSource(imageBaseUrl: string, aspect: `${number}:${number}`): string {
  return `${imageBaseUrl}?ar=${aspect}`;
}
