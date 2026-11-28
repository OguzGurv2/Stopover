import { getAccommodationDetail } from '@stopover/domain';
import { catalog } from '@stopover/fixtures';
import type { Metadata } from 'next';
import { StayDetails } from '@/features/marketplace/details/stay-details';

export const dynamicParams = false;

/** All 96 stays are pre-rendered (static export needs every id at build time). */
export function generateStaticParams() {
  return catalog.accommodations.map((a) => ({ id: a.id }));
}

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const stay = getAccommodationDetail(catalog, id);
  return { title: `${stay.name}, ${stay.destination.name}`, description: stay.description };
}

export default async function StayPage({ params }: Params) {
  const { id } = await params;
  const { reviews: _reviews, ...stay } = getAccommodationDetail(catalog, id);
  return <StayDetails stay={stay} />;
}
