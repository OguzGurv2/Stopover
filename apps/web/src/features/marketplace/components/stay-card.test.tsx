import type { SearchResultItem } from '@stopover/contracts';
import { priceStay } from '@stopover/domain';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StayCard } from './stay-card';

const accommodation: SearchResultItem['accommodation'] = {
  id: 'vie-004',
  destinationId: 'vienna',
  destinationName: 'Vienna',
  name: 'The Holly',
  propertyType: 'hotel',
  starRating: 4,
  neighbourhood: 'Neubau',
  amenities: ['wifi', 'breakfast', 'gym', 'spa', 'parking'],
  cancellationPolicy: { type: 'free-cancellation', freeCancellationDaysBefore: 2 },
  cleaningFeeCents: 1_500,
  ratingAverage: 8.6,
  reviewCount: 14,
};
const price = priceStay({
  nightlyRates: [
    { date: '2027-03-12', rateCents: 14_000 },
    { date: '2027-03-13', rateCents: 15_000 },
  ],
  cleaningFeeCents: 1_500,
  taxRateBps: 1_000,
});
const withOffer: SearchResultItem = {
  accommodation,
  offer: {
    roomTypeId: 'vie-004-r1',
    roomTypeName: 'Double Room',
    maxGuests: 2,
    unitsAvailable: 1,
    price,
    freeCancellationUntil: '2027-03-10',
  },
};

describe('StayCard', () => {
  it('is one labelled article with a single link to the stay', () => {
    render(<StayCard item={withOffer} href="/stays/vie-004/" guests={2} />);
    expect(screen.getByRole('article', { name: 'The Holly' })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'The Holly' })).toHaveAttribute(
      'href',
      '/stays/vie-004/',
    );
    expect(screen.getByText('4-star hotel in Neubau, Vienna')).toBeInTheDocument();
  });

  it('A (standard) shows the stay total, never only a nightly rate', () => {
    render(<StayCard item={withOffer} href="/" guests={2} />);
    expect(screen.getByText('€335.50')).toBeInTheDocument();
    expect(screen.getByText('Includes taxes and fees')).toBeInTheDocument();
  });

  it('B (total-first) leads with the total and its parts and spells out the cancellation terms', () => {
    render(<StayCard item={withOffer} href="/" guests={2} variant="total-first" />);
    expect(screen.getByText('Total for 2 nights')).toBeInTheDocument();
    expect(screen.getByText('€335.50')).toBeInTheDocument();
    expect(screen.getByText(/€290.00 room, €15.00 cleaning, €30.50 taxes/)).toBeInTheDocument();
    expect(screen.getByText(/Full refund up to and including that day/)).toBeInTheDocument();
  });

  it.each(['standard', 'total-first'] as const)(
    'variant %s carries no scarcity or urgency copy, even with one unit left',
    (variant) => {
      const { container } = render(
        <StayCard item={withOffer} href="/" guests={2} variant={variant} />,
      );
      expect(container.textContent).not.toMatch(/only|left|hurry|book now|selling fast|in demand/i);
    },
  );

  it('asks for dates instead of showing a price when there is no offer', () => {
    render(<StayCard item={{ accommodation, offer: null }} href="/" guests={2} />);
    expect(screen.getByText('Add dates to see prices')).toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });
});
