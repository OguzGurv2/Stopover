import { catalog } from '@stopover/fixtures';
import { fireEvent, render, screen } from '@testing-library/react';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardPhoto, galleryPhotos, roomPhotos, STOCK_PHOTOS } from './photos';
import { PhotoCredit, StayPhoto } from './stay-photo';
import unsplashLoader, { photoSource } from './unsplash-loader';

describe('photo assignment', () => {
  it('gives every stay a bedroom or living-room card photo, never repeated within a city', () => {
    const byCity = new Map<string, string[]>();
    for (const stay of catalog.accommodations) {
      const photo = cardPhoto(stay);
      expect(['bedroom', 'living']).toContain(photo.category);
      byCity.set(stay.destinationId, [...(byCity.get(stay.destinationId) ?? []), photo.id]);
    }
    for (const ids of byCity.values()) expect(new Set(ids).size).toBe(ids.length);
  });

  it('is deterministic', () => {
    const stay = catalog.accommodations[17]!;
    expect(galleryPhotos(stay)).toEqual(galleryPhotos(stay));
    expect(cardPhoto(stay)).toBe(cardPhoto({ ...stay }));
  });

  it('builds a 3-4 photo gallery: card photo, the other room kind, a bathroom, a kitchen only with one', () => {
    for (const stay of catalog.accommodations) {
      const gallery = galleryPhotos(stay);
      expect(gallery[0]).toBe(cardPhoto(stay));
      expect(new Set(gallery.map((p) => p.id)).size).toBe(gallery.length);
      const categories = gallery.map((p) => p.category);
      expect(categories).toContain('bathroom');
      expect(categories.includes('bedroom') && categories.includes('living')).toBe(true);
      expect(categories.includes('kitchen')).toBe(stay.amenities.includes('kitchen'));
      expect(gallery).toHaveLength(stay.amenities.includes('kitchen') ? 4 : 3);
    }
  });

  it('gives each room type its own bedroom photo', () => {
    for (const stay of catalog.accommodations) {
      const rooms = catalog.roomTypes.filter((r) => r.accommodationId === stay.id).map((r) => r.id);
      const photos = Object.values(roomPhotos(stay, rooms));
      expect(photos.every((p) => p.category === 'bedroom')).toBe(true);
      expect(new Set(photos.map((p) => p.id)).size).toBe(rooms.length);
    }
  });
});

describe('unsplash loader', () => {
  it('builds imgix crop URLs with the frame aspect ratio as an explicit height', () => {
    const src = photoSource('https://images.unsplash.com/photo-1-abc', '4:3');
    expect(unsplashLoader({ src, width: 384, quality: 68 })).toBe(
      'https://images.unsplash.com/photo-1-abc?auto=format&fit=crop&w=384&h=288&q=68',
    );
    expect(unsplashLoader({ src: 'https://images.unsplash.com/photo-1-abc', width: 96 })).toBe(
      'https://images.unsplash.com/photo-1-abc?auto=format&fit=crop&w=96&q=70',
    );
  });
});

describe('StayPhoto', () => {
  const stay = catalog.accommodations[0]!;
  const photo = cardPhoto(stay);

  it('keeps the drawing underneath and drops the photo if it fails to load', () => {
    const { container } = render(<StayPhoto stay={stay} photo={photo} sizes="100px" alt="Room" />);
    const frame = container.firstElementChild!;
    expect(frame).toHaveAttribute('data-photo-state', 'loading');
    expect(frame.querySelector('svg')).toBeInTheDocument();
    const img = screen.getByRole('img', { name: 'Room' });
    expect(img.getAttribute('srcset')).toContain('images.unsplash.com');
    expect(img).toHaveAttribute('loading', 'lazy');
    fireEvent.error(img);
    expect(frame).toHaveAttribute('data-photo-state', 'failed');
    expect(screen.queryByRole('img', { name: 'Room' })).not.toBeInTheDocument();
    expect(frame.querySelector('svg')).toBeInTheDocument();
  });

  it('loads the above-the-fold photo eagerly with high priority', () => {
    render(<StayPhoto stay={stay} photo={photo} sizes="100px" alt="Room" priority />);
    const img = screen.getByRole('img', { name: 'Room' });
    expect(img).toHaveAttribute('loading', 'eager');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });

  it('credits the photographer and links to the photo page', () => {
    render(<PhotoCredit photo={photo} />);
    expect(
      screen.getByRole('link', { name: `Photo: ${photo.photographer} / Unsplash` }),
    ).toHaveAttribute('href', photo.pageUrl);
  });
});

describe('credits', () => {
  it('docs/credits.md lists every photo with its photographer and page', () => {
    // Vitest may run from the repository root or from apps/web.
    const path = ['docs/credits.md', '../../docs/credits.md']
      .map((p) => resolve(process.cwd(), p))
      .find((p) => existsSync(p));
    const credits = readFileSync(path!, 'utf8');
    for (const photo of STOCK_PHOTOS) {
      expect(credits).toContain(photo.pageUrl);
      expect(credits).toContain(photo.photographer);
    }
  });
});
