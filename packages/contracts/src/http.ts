/**
 * HTTP mapping of the service interfaces, shared by the browser HTTP adapter and the NestJS
 * controllers so the two cannot drift. Search parameters use `serializeSearchQuery`.
 */
export const HTTP_HEADER = {
  idempotencyKey: 'Idempotency-Key',
  requestId: 'X-Request-Id',
} as const;

export const API_ROUTES = {
  health: { method: 'GET', path: '/health' },
  searchStays: { method: 'GET', path: '/v1/stays' },
  getStay: { method: 'GET', path: '/v1/stays/:accommodationId' },
  checkAvailability: { method: 'GET', path: '/v1/stays/:accommodationId/availability' },
  createReservation: { method: 'POST', path: '/v1/reservations' },
  listReservations: { method: 'GET', path: '/v1/reservations' },
  cancelReservation: { method: 'POST', path: '/v1/reservations/:reservationId/cancel' },
  trackEvents: { method: 'POST', path: '/v1/events' },
  listEvents: { method: 'GET', path: '/v1/events' },
  listExperiments: { method: 'GET', path: '/v1/experiments' },
  getExperimentStatus: { method: 'GET', path: '/v1/experiments/:experimentKey/status' },
  setExperimentStatus: { method: 'PUT', path: '/v1/experiments/:experimentKey/status' },
  /** Query: `source`, `from`, `to`, `bucketMs` (`reliabilitySnapshotQuerySchema`). Phase 5. */
  reliabilitySnapshot: { method: 'GET', path: '/v1/metrics/reliability' },
} as const satisfies Record<string, { method: 'GET' | 'POST' | 'PUT'; path: string }>;

export type ApiRouteName = keyof typeof API_ROUTES;

/** Replaces `:name` segments with URL-encoded values. */
export function buildApiPath(path: string, params: Readonly<Record<string, string>> = {}): string {
  return path.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Missing path parameter "${name}" for ${path}`);
    return encodeURIComponent(value);
  });
}
