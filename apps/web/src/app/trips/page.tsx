import { catalog } from '@stopover/fixtures';
import type { Metadata } from 'next';
import type { TripStay } from '@/features/reservations';
import { TripsPage } from '@/features/reservations/trips/trips-page';

export const metadata: Metadata = { title: 'Your trips', robots: { index: false } };

export default function Trips() {
  const destinations = new Map(catalog.destinations.map((d) => [d.id, d.name]));
  // Only what the trip cards draw: small enough to inline, avoids loading the catalog chunk.
  const stays: Record<string, TripStay> = Object.fromEntries(
    catalog.accommodations.map((a) => [
      a.id,
      {
        id: a.id,
        name: a.name,
        destinationId: a.destinationId,
        destinationName: destinations.get(a.destinationId) ?? '',
        propertyType: a.propertyType,
        amenities: a.amenities,
        neighbourhood: a.neighbourhood,
      },
    ]),
  );
  return <TripsPage stays={stays} />;
}
