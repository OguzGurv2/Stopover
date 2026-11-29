import {
  accommodationDetailSchema,
  API_ROUTES,
  availabilityResponseSchema,
  buildApiPath,
  CACHE_STATUSES,
  errorEnvelopeSchema,
  experimentDefinitionSchema,
  experimentStatusInfoSchema,
  HTTP_HEADER,
  productEventSchema,
  reliabilitySnapshotSchema,
  reservationSchema,
  searchQuerySchema,
  searchResultPageSchema,
  serializeSearchQuery,
  ServiceError,
  trackResultSchema,
  type ApiRouteName,
  type CallOptions,
  type ServiceContainer,
} from '@stopover/contracts';
import { callContextOf } from '../call-context';
import { memoRetry } from '../demo/load';
import type { TelemetryRecorder } from '../telemetry/recorder';

const CACHE_HEADER = 'X-Stopover-Cache';
const reservationListSchema = reservationSchema.array();
const eventListSchema = productEventSchema.array();
const experimentListSchema = experimentDefinitionSchema.array();
const apiSnapshotSchema = reliabilitySnapshotSchema.refine(
  (snapshot) => snapshot.source === 'measured-local-api',
);

function searchParams(
  values: Readonly<Record<string, string | number | readonly string[] | undefined>>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) continue;
    if (typeof value === 'string' || typeof value === 'number') params.set(key, String(value));
    else for (const item of value) params.append(key, item);
  }
  return params;
}

interface RequestOptions {
  params?: Readonly<Record<string, string>>;
  query?: URLSearchParams;
  body?: unknown;
  idempotencyKey?: string;
}

interface ResponseSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: unknown };
}

export function createHttpServices(apiUrl: string, telemetry: TelemetryRecorder): ServiceContainer {
  async function request<T>(
    name: ApiRouteName,
    schema: ResponseSchema<T>,
    options: CallOptions | undefined,
    { params, query, body, idempotencyKey }: RequestOptions = {},
  ): Promise<T> {
    const signal = options?.signal;
    signal?.throwIfAborted();
    const route = API_ROUTES[name];
    const path = buildApiPath(route.path, params);
    const search = query?.toString();
    const url = `${apiUrl}${path}${search ? `?${search}` : ''}`;
    const context = callContextOf(options);
    const cacheable = name === 'searchStays' || name === 'getStay';
    const headers = new Headers({ Accept: 'application/json' });
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    if (idempotencyKey !== undefined) headers.set(HTTP_HEADER.idempotencyKey, idempotencyKey);
    if (cacheable && context) {
      delete context.cache;
      if (context.bypassCache) headers.set('Cache-Control', 'no-cache');
    }

    const json = body === undefined ? undefined : JSON.stringify(body);
    let response: Response;
    try {
      response = await fetch(url, { method: route.method, headers, body: json, signal });
    } catch (cause) {
      signal?.throwIfAborted();
      throw new ServiceError('UNAVAILABLE', 'Could not reach the local API.', { cause });
    }

    if (cacheable && context) {
      const reportedCache = response.headers.get(CACHE_HEADER);
      context.cache = CACHE_STATUSES.find((cache) => cache === reportedCache);
    }

    const requestId = response.headers.get(HTTP_HEADER.requestId) ?? undefined;
    const fallbackError = (cause: unknown) => {
      if ([502, 503].includes(response.status)) {
        return new ServiceError('UNAVAILABLE', 'The local API is unavailable.', {
          requestId,
          cause,
        });
      }
      if (response.status === 504) {
        return new ServiceError('TIMEOUT', 'The local API did not respond in time.', {
          requestId,
          cause,
        });
      }
      return new ServiceError('INTERNAL', 'The local API returned an invalid response.', {
        requestId,
        cause,
      });
    };

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (cause) {
      signal?.throwIfAborted();
      throw fallbackError(cause);
    }
    signal?.throwIfAborted();
    if (!response.ok) {
      const envelope = errorEnvelopeSchema.safeParse(payload);
      if (!envelope.success) throw fallbackError(envelope.error);
      const error = envelope.data.error;
      throw new ServiceError(error.code, error.message, {
        details: error.details,
        requestId: error.requestId ?? requestId,
      });
    }
    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw fallbackError(parsed.error);
    return parsed.data;
  }

  const metrics = memoRetry(() =>
    import('../metrics')
      .then(({ createBrowserMetrics }) =>
        createBrowserMetrics({
          telemetry,
          localApi: {
            getReliabilitySnapshot: (query, options) =>
              request('reliabilitySnapshot', apiSnapshotSchema, options, {
                query: searchParams(query),
              }),
          },
        }),
      )
      .catch((cause: unknown) => {
        throw new ServiceError('UNAVAILABLE', 'Could not load the reliability metrics.', { cause });
      }),
  );

  return {
    marketplace: {
      async searchStays(query, options) {
        options?.signal?.throwIfAborted();
        const parsed = searchQuerySchema.safeParse(query);
        if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
        return request('searchStays', searchResultPageSchema, options, {
          query: serializeSearchQuery(parsed.data),
        });
      },
      getStay: (accommodationId, options) =>
        request('getStay', accommodationDetailSchema, options, { params: { accommodationId } }),
      checkAvailability: ({ accommodationId, ...query }, options) =>
        request('checkAvailability', availabilityResponseSchema, options, {
          params: { accommodationId },
          query: searchParams(query),
        }),
    },
    reservations: {
      createReservation: (input, options) =>
        request('createReservation', reservationSchema, options, {
          body: input,
          idempotencyKey: options.idempotencyKey,
        }),
      cancelReservation: (input, options) =>
        request('cancelReservation', reservationSchema, options, {
          params: { reservationId: input.reservationId },
          body: input,
        }),
      listReservations: (query, options) =>
        request('listReservations', reservationListSchema, options, { query: searchParams(query) }),
    },
    events: {
      track: (events, options) =>
        request('trackEvents', trackResultSchema, options, { body: { events } }),
      list: (query, options) =>
        request('listEvents', eventListSchema, options, { query: searchParams(query) }),
    },
    experiments: {
      listExperiments: (options) => request('listExperiments', experimentListSchema, options),
      getExperimentStatus: (experimentKey, options) =>
        request('getExperimentStatus', experimentStatusInfoSchema, options, {
          params: { experimentKey },
        }),
      setExperimentStatus: (input, options) =>
        request('setExperimentStatus', experimentStatusInfoSchema, options, {
          params: { experimentKey: input.key },
          body: input,
        }),
    },
    metrics: {
      getReliabilitySnapshot: async (...args) => (await metrics()).getReliabilitySnapshot(...args),
      clearMeasurements: async (...args) => (await metrics()).clearMeasurements(...args),
    },
  };
}
