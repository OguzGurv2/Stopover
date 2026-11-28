/**
 * The single source of truth for product naming. UI and docs read from here instead of
 * hard-coding the name, so a rename is a one-line change.
 */
export const BRAND = {
  /** Full display name, used in page titles and headings. */
  name: 'Stopover',
  /** Short name for tight spaces (tab titles, app manifest). */
  shortName: 'Stopover',
  /** One-line description of the product. Plain and specific. */
  tagline: 'Short stays with the full price up front.',
  /** Lower-case slug for package names, service names and file names. */
  slug: 'stopover',
  /** Shown wherever data could be mistaken for a real booking service. */
  disclaimer:
    'Portfolio project. Properties, prices, reviews and reservations are fictional and room photos are stock images; no real bookings are made.',
} as const;

export type Brand = typeof BRAND;
