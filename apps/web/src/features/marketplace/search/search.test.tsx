import { DEFAULT_SEARCH_QUERY, ServiceError, type SearchResultItem } from '@stopover/contracts';
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { priceRangeError, sortOptions } from './filters';
import { Results, resultsHeading } from './results';
import { dateErrors, suggestDestinations } from './search-form';

const destinations = [
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal' },
  { id: 'paris', name: 'Paris', country: 'France' },
  { id: 'vienna', name: 'Vienna', country: 'Austria' },
];

describe('search form rules', () => {
  it('suggests destinations by city or country, accent- and case-insensitive', () => {
    expect(suggestDestinations(destinations, '').map((o) => o.label)).toEqual([
      'Lisbon',
      'Paris',
      'Vienna',
    ]);
    expect(suggestDestinations(destinations, 'FRA').map((o) => o.label)).toEqual(['Paris']);
    expect(suggestDestinations(destinations, 'lísb').map((o) => o.label)).toEqual(['Lisbon']);
  });

  it('validates dates against the business rules relative to today', () => {
    expect(dateErrors({ checkIn: '', checkOut: '' }, '2027-03-01')).toEqual({});
    expect(dateErrors({ checkIn: '2027-03-05', checkOut: '' }, '2027-03-01')).toEqual({
      checkOut: 'Choose a check-out date',
    });
    expect(dateErrors({ checkIn: '2027-02-27', checkOut: '2027-03-02' }, '2027-03-01')).toEqual({
      checkIn: 'Check-in cannot be in the past',
    });
    expect(dateErrors({ checkIn: '2027-03-02', checkOut: '2027-04-10' }, '2027-03-01')).toEqual({
      checkOut: 'Stays are limited to 30 nights',
    });
  });

  it('disables price sorting without dates and checks the price range order', () => {
    expect(
      sortOptions(false)
        .filter((o) => o.disabled)
        .map((o) => o.value),
    ).toEqual(['price-asc', 'price-desc']);
    expect(sortOptions(true).some((o) => o.disabled)).toBe(false);
    expect(priceRangeError('500', '200')).toBeDefined();
    expect(priceRangeError('200', '')).toBeUndefined();
  });
});

describe('Results', () => {
  it('names the result set after the city when the text is a destination', () => {
    expect(
      resultsHeading(12, { ...DEFAULT_SEARCH_QUERY, destination: 'lisbon' }, destinations),
    ).toBe('12 stays in Lisbon');
    expect(
      resultsHeading(1, { ...DEFAULT_SEARCH_QUERY, destination: 'Alfama' }, destinations),
    ).toBe('1 stay matching “Alfama”');
    expect(resultsHeading(95, DEFAULT_SEARCH_QUERY, destinations)).toBe('95 stays in 3 cities');
  });

  it('shows an error with a working retry', async () => {
    const onRetry = vi.fn();
    render(
      <Results
        query={DEFAULT_SEARCH_QUERY}
        destinations={destinations}
        status="error"
        items={[]}
        total={0}
        hasMore={false}
        error={new ServiceError('UNAVAILABLE', 'Could not load the stay catalog.')}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the stay catalog.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('turns an empty result into next steps', async () => {
    const onApply = vi.fn();
    render(
      <Results
        query={{ ...DEFAULT_SEARCH_QUERY, destination: 'Oslo', amenities: ['pool'] }}
        destinations={destinations}
        status="ready"
        items={[]}
        total={0}
        hasMore={false}
        onApply={onApply}
      />,
    );
    expect(screen.getByRole('heading', { name: 'No stays match this search' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ amenities: [] }));
  });

  it('announces the result count politely and says when prices need dates', () => {
    render(
      <Results
        query={DEFAULT_SEARCH_QUERY}
        destinations={destinations}
        status="ready"
        items={[]}
        total={0}
        hasMore={false}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('0 stays in 3 cities. Showing 0.');
    expect(screen.getByText('Add dates to see prices')).toBeInTheDocument();
  });

  it('reports the cards as shown only when at least one card is on screen', () => {
    const item: SearchResultItem = {
      accommodation: {
        id: 'lis-003',
        destinationId: 'lisbon',
        destinationName: 'Lisbon',
        name: 'Casa Azulejo',
        propertyType: 'guesthouse',
        starRating: null,
        neighbourhood: 'Alfama',
        amenities: ['wifi'],
        cancellationPolicy: { type: 'non-refundable' },
        cleaningFeeCents: 0,
        ratingAverage: 8.1,
        reviewCount: 9,
      },
      offer: null,
    };
    const props = {
      query: DEFAULT_SEARCH_QUERY,
      destinations,
      total: 1,
      hasMore: false,
      variant: 'total-first' as const,
    };
    const onCardsShown = vi.fn();
    const view = render(
      <Results {...props} status="loading" items={[]} onCardsShown={onCardsShown} />,
    );
    view.rerender(<Results {...props} status="ready" items={[]} onCardsShown={onCardsShown} />);
    view.rerender(
      <Results
        {...props}
        status="error"
        items={[]}
        error={new ServiceError('UNAVAILABLE', 'x')}
        onCardsShown={onCardsShown}
      />,
    );
    expect(onCardsShown).not.toHaveBeenCalled();
    view.rerender(<Results {...props} status="ready" items={[item]} onCardsShown={onCardsShown} />);
    expect(onCardsShown).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('article', { name: 'Casa Azulejo' })).toHaveAttribute(
      'data-variant',
      'total-first',
    );
  });
});
