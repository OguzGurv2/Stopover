import {
  DEFAULT_SEARCH_QUERY,
  serializeSearchQuery,
  ServiceError,
  type AvailabilityRequest,
  type AvailabilityResponse,
  type CreateReservationInput,
  type EventListQuery,
  type ExperimentStatusInfo,
  type ProductEvent,
  type Reservation,
  type SearchResultPage,
} from '@stopover/contracts';
import { getAccommodationDetail, summariseRequests } from '@stopover/domain';
import { SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import { catalog } from '@stopover/fixtures';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPlatform } from '../container';
import { createTelemetryRecorder } from '../telemetry/recorder';
import { createHttpContainer } from './index';

const apiUrl = 'http://localhost:4000';
const participantId = '8a724479-6de3-4ab2-8770-b4c8d456da43';
const reservationId = '8238fe28-fa80-4eb4-99fb-9b27cc051751';
const stay = getAccommodationDetail(catalog, catalog.accommodations[0]!.id);
const availability: AvailabilityRequest = {
  accommodationId: stay.id,
  roomTypeId: stay.roomTypes[0]!.id,
  checkIn: '2027-02-01',
  checkOut: '2027-02-02',
  guests: 2,
};
const page: SearchResultPage = { items: [], nextCursor: 'next-page', total: 0, pageSize: 12 };
const input: CreateReservationInput = {
  ...availability,
  roomTypeId: stay.roomTypes[0]!.id,
  participantId,
  expectedTotalCents: 12_000,
};
const reservation: Reservation = {
  id: reservationId,
  status: 'confirmed',
  participantId,
  accommodationId: stay.id,
  roomTypeId: input.roomTypeId,
  accommodationName: stay.name,
  roomTypeName: stay.roomTypes[0]!.name,
  checkIn: input.checkIn,
  checkOut: input.checkOut,
  guests: input.guests,
  price: {
    currency: 'EUR',
    nights: [{ date: input.checkIn, rateCents: 12_000 }],
    nightCount: 1,
    roomSubtotalCents: 12_000,
    cleaningFeeCents: 0,
    taxRateBps: 0,
    taxesCents: 0,
    totalCents: 12_000,
    averageNightlyRateCents: 12_000,
  },
  cancellationPolicy: stay.cancellationPolicy,
  freeCancellationUntil: null,
  createdAt: '2027-01-01T00:00:00Z',
  cancelledAt: null,
  refundCents: null,
};
const cancel = { participantId, reservationId };
const cancelled: Reservation = {
  ...reservation,
  status: 'cancelled',
  cancelledAt: '2027-01-02T00:00:00Z',
  refundCents: 0,
};
const idempotencyKey = 'reservation-attempt-1';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function requestAt(index: number) {
  const [input, init] = fetchMock.mock.calls[index]!;
  if (typeof input !== 'string') throw new TypeError('Expected a URL string');
  return {
    url: new URL(input),
    method: init?.method,
    body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    headers: new Headers(init?.headers),
    signal: init?.signal,
  };
}

describe('local HTTP adapter', () => {
  it('uses the canonical search query, detail schema, and availability path and params', async () => {
    const { marketplace } = createHttpContainer(apiUrl);
    const query = { ...DEFAULT_SEARCH_QUERY, destination: ' Praça ', cursor: 'a+b?' };
    const response: AvailabilityResponse = {
      accommodationId: stay.id,
      checkIn: availability.checkIn,
      checkOut: availability.checkOut,
      guests: 2,
      nightCount: 1,
      freeCancellationUntil: null,
      rooms: [],
    };
    fetchMock
      .mockResolvedValueOnce(Response.json(page))
      .mockResolvedValueOnce(Response.json(stay))
      .mockResolvedValueOnce(Response.json(response));

    await expect(marketplace.searchStays(query)).resolves.toEqual(page);
    await expect(marketplace.getStay(stay.id)).resolves.toEqual(stay);
    await expect(marketplace.checkAvailability(availability)).resolves.toEqual(response);
    expect(requestAt(0).url.href).toBe(`${apiUrl}/v1/stays?${serializeSearchQuery(query)}`);
    expect(requestAt(1).url.pathname).toBe(`/v1/stays/${stay.id}`);
    expect(requestAt(2).url.pathname).toBe(`/v1/stays/${stay.id}/availability`);
    expect(Object.fromEntries(requestAt(2).url.searchParams)).toEqual({
      checkIn: availability.checkIn,
      checkOut: availability.checkOut,
      guests: '2',
      roomTypeId: availability.roomTypeId,
    });
    expect(fetchMock.mock.calls.map((_, index) => requestAt(index).method)).toEqual([
      'GET',
      'GET',
      'GET',
    ]);
  });

  it('sends reservation JSON, the idempotency key, participant query and full cancel input', async () => {
    const { reservations } = createHttpContainer(apiUrl);
    fetchMock
      .mockResolvedValueOnce(Response.json(reservation, { status: 201 }))
      .mockResolvedValueOnce(Response.json([reservation]))
      .mockResolvedValueOnce(Response.json(cancelled));

    await expect(reservations.createReservation(input, { idempotencyKey })).resolves.toEqual(
      reservation,
    );
    await expect(reservations.listReservations({ participantId })).resolves.toEqual([reservation]);
    await expect(reservations.cancelReservation(cancel)).resolves.toEqual(cancelled);
    expect(requestAt(0)).toMatchObject({ method: 'POST', body: input });
    expect(requestAt(0).url.pathname).toBe('/v1/reservations');
    expect(requestAt(0).headers.get('Idempotency-Key')).toBe(idempotencyKey);
    expect(requestAt(0).headers.get('Content-Type')).toBe('application/json');
    expect(requestAt(1).method).toBe('GET');
    expect(requestAt(1).url.href).toBe(`${apiUrl}/v1/reservations?participantId=${participantId}`);
    expect(requestAt(2)).toMatchObject({ method: 'POST', body: cancel });
    expect(requestAt(2).url.pathname).toBe(`/v1/reservations/${reservationId}/cancel`);
  });

  it('posts event batches, repeats type query keys, and sends the full experiment update', async () => {
    const { events, experiments } = createHttpContainer(apiUrl);
    const event: ProductEvent = {
      type: 'stay_viewed',
      eventId: reservationId,
      participantId,
      occurredAt: '2027-01-01T00:00:00Z',
      source: 'local-api',
      properties: { accommodationId: stay.id, resultPosition: null },
    };
    const filters: EventListQuery = {
      source: 'local-api',
      types: ['stay_viewed', 'search_performed'],
      participantId,
      limit: 10,
    };
    const status: ExperimentStatusInfo = {
      key: SEARCH_CARD_EXPERIMENT.key,
      status: 'running',
      startedAt: '2027-01-01T00:00:00Z',
      stoppedAt: null,
    };
    const update = { key: status.key, status: status.status };
    fetchMock
      .mockResolvedValueOnce(Response.json({ accepted: 1, duplicates: 0 }))
      .mockResolvedValueOnce(Response.json([event]))
      .mockResolvedValueOnce(Response.json([SEARCH_CARD_EXPERIMENT]))
      .mockResolvedValueOnce(Response.json(status))
      .mockResolvedValueOnce(Response.json(status));

    await expect(events.track([event])).resolves.toEqual({ accepted: 1, duplicates: 0 });
    await expect(events.list(filters)).resolves.toEqual([event]);
    await expect(experiments.listExperiments()).resolves.toEqual([SEARCH_CARD_EXPERIMENT]);
    await expect(experiments.getExperimentStatus(status.key)).resolves.toEqual(status);
    await expect(experiments.setExperimentStatus(update)).resolves.toEqual(status);
    expect(requestAt(0)).toMatchObject({ method: 'POST', body: { events: [event] } });
    expect(requestAt(0).url.pathname).toBe('/v1/events');
    expect(requestAt(1).url.pathname).toBe('/v1/events');
    expect(requestAt(1).url.searchParams.getAll('types')).toEqual(filters.types);
    expect(requestAt(1).url.searchParams.get('source')).toBe(filters.source);
    expect(requestAt(1).url.searchParams.get('participantId')).toBe(participantId);
    expect(requestAt(1).url.searchParams.get('limit')).toBe('10');
    expect(requestAt(2).url.pathname).toBe('/v1/experiments');
    expect(requestAt(3).url.pathname).toBe(`/v1/experiments/${status.key}/status`);
    expect(requestAt(4)).toMatchObject({ method: 'PUT', body: update });
    expect(requestAt(4).url.pathname).toBe(requestAt(3).url.pathname);
  });

  it('preserves typed server errors and normalises network and invalid success responses', async () => {
    const { reservations } = createHttpContainer(apiUrl);
    const denied = new ServiceError('PRICE_CHANGED', 'Price changed', {
      details: { expectedTotalCents: 12000 },
    });
    fetchMock
      .mockResolvedValueOnce(
        Response.json(denied.toEnvelope(), {
          status: 409,
          headers: { 'X-Request-Id': 'response-id' },
        }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ reservation }));

    const reserve = () => reservations.createReservation(input, { idempotencyKey });
    await expect(reserve()).rejects.toMatchObject({
      code: denied.code,
      message: denied.message,
      details: denied.details,
      requestId: 'response-id',
    });
    await expect(reserve()).rejects.toMatchObject({ code: 'UNAVAILABLE' });
    await expect(reserve()).rejects.toMatchObject({ code: 'INTERNAL' });
  });

  it('forwards the caller signal and preserves its abort reason even if fetch rejects differently', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new TypeError('fetch stopped')));
        }),
    );
    const result = createHttpContainer(apiUrl).reservations.listReservations(
      { participantId },
      { signal: controller.signal },
    );
    const reason = new DOMException('Search superseded', 'AbortError');
    const assertion = expect(result).rejects.toBe(reason);
    await vi.waitFor(() => expect(requestAt(0).signal).toBe(controller.signal));
    controller.abort(reason);
    await assertion;
  });

  it('retries a local cancellation after a retryable error, forwarding the same input', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { services } = createPlatform(
      { mode: 'local', apiUrl },
      {
        telemetry: createTelemetryRecorder({ openStore: null }),
      },
    );
    fetchMock
      .mockResolvedValueOnce(
        Response.json(new ServiceError('UNAVAILABLE', 'try again').toEnvelope(), { status: 503 }),
      )
      .mockResolvedValueOnce(Response.json(cancelled));
    await expect(services.reservations.cancelReservation(cancel)).resolves.toEqual(cancelled);
    expect(requestAt(0).body).toEqual(cancel);
    expect(requestAt(1).body).toEqual(cancel);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forwards cache bypass and keeps browser measurements and clearing off the API', async () => {
    const telemetry = createTelemetryRecorder({ openStore: null });
    const { services } = createPlatform({ mode: 'local', apiUrl }, { telemetry });
    const now = Date.now();
    const bucketMs = 5000;
    const window = { from: now - 60000, to: now + 10000, bucketMs };
    const serverQuery = { ...window, source: 'measured-local-api' } as const;
    const browserQuery = { ...window, source: 'measured-browser' } as const;
    const server = summariseRequests([], { ...serverQuery, generatedAt: now });
    fetchMock
      .mockResolvedValueOnce(Response.json(page, { headers: { 'X-Stopover-Cache': 'bypass' } }))
      .mockResolvedValueOnce(Response.json(server));
    // The fault interceptor sets the cache bypass hint on the same context the adapter receives.
    const { newCallContext, withCallContext } = await import('../call-context');
    const options = withCallContext([], 0, { ...newCallContext(), bypassCache: true })[0];
    await createHttpContainer(apiUrl).marketplace.searchStays(
      DEFAULT_SEARCH_QUERY,
      options as { signal?: AbortSignal },
    );
    expect(requestAt(0).headers.get('Cache-Control')).toBe('no-cache');
    await expect(services.metrics.getReliabilitySnapshot(serverQuery)).resolves.toEqual(server);
    expect(requestAt(1).url.pathname).toBe('/v1/metrics/reliability');
    expect(Object.fromEntries(requestAt(1).url.searchParams)).toEqual({
      source: 'measured-local-api',
      from: String(window.from),
      to: String(window.to),
      bucketMs: '5000',
    });
    await expect(services.metrics.getReliabilitySnapshot(browserQuery)).resolves.toMatchObject({
      source: 'measured-browser',
    });
    await expect(
      services.metrics.clearMeasurements({ source: 'measured-browser' }),
    ).resolves.toBeUndefined();
    await expect(
      services.metrics.clearMeasurements({ source: 'measured-local-api' }),
    ).rejects.toMatchObject({
      code: 'UNAVAILABLE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
