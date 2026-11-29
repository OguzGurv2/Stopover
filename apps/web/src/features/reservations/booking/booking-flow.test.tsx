import {
  ServiceError,
  type AvailabilityResponse,
  type CreateReservationInput,
  type CreateReservationOptions,
  type PriceBreakdown,
  type Reservation,
  type RoomType,
} from '@stopover/contracts';
import { addDays, priceStay } from '@stopover/domain';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider, systemClock } from '@/platform';
import { fakePlatform } from '../../../../test/fake-platform';
import { BookingFlow, type BookingStay } from './booking-flow';

const today = systemClock.today();
const checkIn = addDays(today, 20);
const checkOut = addDays(today, 22);

let search = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => '/stays/lis-003/book/',
}));

const stay: BookingStay = {
  id: 'lis-003',
  name: 'The Sycamore',
  destinationId: 'lisbon',
  destinationName: 'Lisbon',
  propertyType: 'hotel',
  amenities: ['wifi'],
  starRating: 4,
  neighbourhood: 'Cais do Sodré',
  checkInFrom: '15:00',
  checkOutUntil: '11:00',
  cancellationPolicy: { type: 'free-cancellation', freeCancellationDaysBefore: 3 },
};
const room: RoomType = {
  id: 'lis-003-r1',
  accommodationId: 'lis-003',
  name: 'Double Room',
  description: 'Quiet room at the back.',
  maxGuests: 2,
  bedConfiguration: '1 double bed',
  sizeSqm: 18,
  baseRateCents: 10_000,
  baseInventory: 4,
};

const price = (rate: number): PriceBreakdown =>
  priceStay({
    nightlyRates: [
      { date: checkIn, rateCents: rate },
      { date: addDays(checkIn, 1), rateCents: rate },
    ],
    cleaningFeeCents: 2_000,
    taxRateBps: 600,
  });

const availability = (p: PriceBreakdown): AvailabilityResponse => ({
  accommodationId: stay.id,
  checkIn,
  checkOut,
  guests: 2,
  nightCount: 2,
  freeCancellationUntil: addDays(checkIn, -3),
  rooms: [
    {
      roomTypeId: room.id,
      roomTypeName: room.name,
      maxGuests: 2,
      status: 'available',
      unitsAvailable: 2,
      price: p,
    },
  ],
});

const reservationFor = (input: CreateReservationInput, p: PriceBreakdown): Reservation => ({
  id: '9b2f5c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e',
  status: 'confirmed',
  participantId: input.participantId,
  accommodationId: stay.id,
  roomTypeId: room.id,
  accommodationName: stay.name,
  roomTypeName: room.name,
  checkIn,
  checkOut,
  guests: 2,
  price: p,
  cancellationPolicy: stay.cancellationPolicy,
  freeCancellationUntil: addDays(checkIn, -3),
  createdAt: new Date().toISOString(),
  cancelledAt: null,
  refundCents: null,
});

function renderFlow(platform: ReturnType<typeof fakePlatform>) {
  return render(
    <PlatformProvider platform={platform}>
      <BookingFlow stay={stay} roomTypes={[room]} />
    </PlatformProvider>,
  );
}

beforeEach(() => {
  search = `room=${room.id}&checkin=${checkIn}&checkout=${checkOut}`;
});

describe('BookingFlow', () => {
  it('shows the full breakdown and states that no personal data is needed', async () => {
    const original = price(9_000);
    renderFlow(
      fakePlatform({
        marketplace: { checkAvailability: vi.fn(() => Promise.resolve(availability(original))) },
      }),
    );
    const total = await screen.findByRole('button', { name: /Confirm reservation, €/ });
    expect(total).toHaveTextContent('€212.00');
    const table = screen.getByRole('table', { name: 'Price for your stay' });
    expect(within(table).getByText('Cleaning fee')).toBeInTheDocument();
    expect(screen.getByText('No name, email or card needed')).toBeInTheDocument();
  });

  it('on PRICE_CHANGED shows the new total and confirms it as a new attempt with a new key', async () => {
    const original = price(9_000);
    const raised = price(9_500);
    const calls: { input: CreateReservationInput; options: CreateReservationOptions }[] = [];
    const createReservation = vi.fn(
      (input: CreateReservationInput, options: CreateReservationOptions) => {
        calls.push({ input, options });
        if (calls.length === 1) {
          return Promise.reject(
            new ServiceError('PRICE_CHANGED', 'Price changed', {
              details: { expectedTotalCents: original.totalCents, price: raised },
            }),
          );
        }
        return Promise.resolve(reservationFor(input, raised));
      },
    );
    renderFlow(
      fakePlatform({
        marketplace: { checkAvailability: vi.fn(() => Promise.resolve(availability(original))) },
        reservations: { createReservation },
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Confirm reservation/ }));
    expect(await screen.findByText('The total has changed')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: /Confirm reservation, €222.60/ });
    await userEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Reserved' })).toHaveFocus();

    expect(calls[0]!.input.expectedTotalCents).toBe(original.totalCents);
    expect(calls[1]!.input.expectedTotalCents).toBe(raised.totalCents);
    expect(calls[1]!.options.idempotencyKey).not.toBe(calls[0]!.options.idempotencyKey);
  });

  it('after a timeout, says the reservation may be saved and checks with the same key', async () => {
    const original = price(9_000);
    const keys: string[] = [];
    const createReservation = vi.fn(
      (input: CreateReservationInput, options: CreateReservationOptions) => {
        keys.push(options.idempotencyKey);
        return keys.length === 1
          ? Promise.reject(new ServiceError('TIMEOUT', 'No answer within 4 seconds.'))
          : Promise.resolve(reservationFor(input, original));
      },
    );
    renderFlow(
      fakePlatform({
        marketplace: { checkAvailability: vi.fn(() => Promise.resolve(availability(original))) },
        reservations: { createReservation },
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Confirm reservation/ }));
    expect(await screen.findByText('No answer yet: your reservation may be saved')).toBeVisible();
    expect(screen.getByText(/you end up with one reservation, never two/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Check and finish reservation' }));
    await screen.findByRole('heading', { name: 'Reserved' });
    expect(screen.getByText('Confirmed after a timeout')).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it('retries an outage with the same idempotency key, without a timeout note', async () => {
    const original = price(9_000);
    const keys: string[] = [];
    const createReservation = vi.fn(
      (input: CreateReservationInput, options: CreateReservationOptions) => {
        keys.push(options.idempotencyKey);
        return keys.length === 1
          ? Promise.reject(new ServiceError('UNAVAILABLE', 'The service is not responding.'))
          : Promise.resolve(reservationFor(input, original));
      },
    );
    renderFlow(
      fakePlatform({
        marketplace: { checkAvailability: vi.fn(() => Promise.resolve(availability(original))) },
        reservations: { createReservation },
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Confirm reservation/ }));
    expect(await screen.findByText(/Trying again is safe/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { name: 'Reserved' });
    expect(screen.queryByText('Confirmed after a timeout')).toBeNull();
    expect(keys[1]).toBe(keys[0]);
  });

  it('explains a lost race and offers other rooms instead of a retry', async () => {
    const original = price(9_000);
    renderFlow(
      fakePlatform({
        marketplace: { checkAvailability: vi.fn(() => Promise.resolve(availability(original))) },
        reservations: {
          createReservation: vi.fn(() =>
            Promise.reject(new ServiceError('RESERVATION_CONFLICT', 'Lost the race')),
          ),
        },
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Confirm reservation/ }));
    const summary = await screen.findByRole('alert');
    expect(summary).toHaveTextContent('Someone else reserved the last unit');
    expect(summary).toHaveFocus();
    expect(screen.queryByRole('button', { name: /Confirm reservation/ })).not.toBeInTheDocument();
  });

  it('rejects an incomplete link without calling the service', () => {
    search = `room=${room.id}`;
    const checkAvailability = vi.fn();
    renderFlow(fakePlatform({ marketplace: { checkAvailability } }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose your check-in and check-out dates');
    expect(checkAvailability).not.toHaveBeenCalled();
  });
});
