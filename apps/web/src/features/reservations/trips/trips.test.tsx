import type { Reservation } from '@stopover/contracts';
import { addDays, priceStay } from '@stopover/domain';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PlatformProvider, systemClock } from '@/platform';
import { fakePlatform } from '../../../../test/fake-platform';
import { groupTrips, TripsPage } from './trips-page';

const today = systemClock.today();
const checkIn = addDays(today, 10);

const reservation: Reservation = {
  id: '9b2f5c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e',
  status: 'confirmed',
  participantId: '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
  accommodationId: 'ams-002',
  roomTypeId: 'ams-002-r1',
  accommodationName: 'Hotel Vale',
  roomTypeName: 'Double Room',
  checkIn,
  checkOut: addDays(checkIn, 2),
  guests: 2,
  price: priceStay({
    nightlyRates: [
      { date: checkIn, rateCents: 12_000 },
      { date: addDays(checkIn, 1), rateCents: 12_000 },
    ],
    cleaningFeeCents: 0,
    taxRateBps: 1_250,
  }),
  cancellationPolicy: { type: 'free-cancellation', freeCancellationDaysBefore: 1 },
  freeCancellationUntil: addDays(checkIn, -1),
  createdAt: new Date().toISOString(),
  cancelledAt: null,
  refundCents: null,
};

describe('groupTrips', () => {
  it('splits by what can still be done with each reservation', () => {
    const past = {
      ...reservation,
      id: 'a',
      checkIn: addDays(today, -5),
      checkOut: addDays(today, -3),
    };
    const now = {
      ...reservation,
      id: 'b',
      checkIn: addDays(today, -1),
      checkOut: addDays(today, 1),
    };
    const cancelled = { ...reservation, id: 'c', status: 'cancelled' as const };
    const groups = groupTrips([reservation, past, now, cancelled], today);
    expect(groups.upcoming.map((r) => r.id)).toEqual([reservation.id]);
    expect(groups.current.map((r) => r.id)).toEqual(['b']);
    expect(groups.past.map((r) => r.id)).toEqual(['a']);
    expect(groups.cancelled.map((r) => r.id)).toEqual(['c']);
  });
});

describe('TripsPage', () => {
  it('cancels after confirmation, states the refund and moves the trip to Cancelled', async () => {
    const cancelReservation = vi.fn(() =>
      Promise.resolve({
        ...reservation,
        status: 'cancelled' as const,
        cancelledAt: new Date().toISOString(),
        refundCents: reservation.price.totalCents,
      }),
    );
    const platform = fakePlatform({
      reservations: {
        listReservations: vi.fn(() => Promise.resolve([reservation])),
        cancelReservation,
      },
    });
    render(
      <PlatformProvider platform={platform}>
        <TripsPage stays={{}} />
      </PlatformProvider>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cancel reservation at Hotel Vale' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Cancel your stay at Hotel Vale?' });
    expect(dialog).toHaveAccessibleDescription(/full refund of €270.00/);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel reservation' }));
    expect(cancelReservation).toHaveBeenCalledOnce();
    expect(await screen.findByText(/is cancelled\. €270.00 refunded/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cancelled (1)' })).toBeInTheDocument();
    expect(screen.getByText(/memory|not allow the demo to store data/)).toBeInTheDocument();
  });
});
