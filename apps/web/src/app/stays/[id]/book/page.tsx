import { getAccommodationDetail } from '@stopover/domain';
import { catalog } from '@stopover/fixtures';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BookingFlow } from '@/features/reservations/booking/booking-flow';

export const dynamicParams = false;

export function generateStaticParams() {
  return catalog.accommodations.map((a) => ({ id: a.id }));
}

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  return { title: `Reserve ${getAccommodationDetail(catalog, id).name}`, robots: { index: false } };
}

export default async function BookPage({ params }: Params) {
  const { id } = await params;
  const detail = getAccommodationDetail(catalog, id);
  const stay = {
    id: detail.id,
    name: detail.name,
    destinationId: detail.destinationId,
    destinationName: detail.destination.name,
    propertyType: detail.propertyType,
    amenities: detail.amenities,
    starRating: detail.starRating,
    neighbourhood: detail.neighbourhood,
    checkInFrom: detail.checkInFrom,
    checkOutUntil: detail.checkOutUntil,
    cancellationPolicy: detail.cancellationPolicy,
  };
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          <h1 className="display-tight text-4xl text-ink">Review and reserve</h1>
          <p className="mt-2 text-slate">Loading the room and price for your dates.</p>
          <noscript>
            <p className="mt-4 rounded-control border border-caution/30 bg-caution-tint px-3 py-2 text-sm text-ink">
              Reserving needs JavaScript: the price check and the reservation run in your browser.
            </p>
          </noscript>
        </div>
      }
    >
      <BookingFlow stay={stay} roomTypes={detail.roomTypes} />
    </Suspense>
  );
}
