import type { AccommodationDetail } from './catalog.js';
import type { AvailabilityRequest, AvailabilityResponse } from './availability.js';
import type { EventListQuery, ProductEvent, TrackResult } from './events.js';
import type {
  ExperimentDefinition,
  ExperimentStatusInfo,
  SetExperimentStatusInput,
} from './experiments.js';
import type { CallOptions } from './primitives.js';
import type { ReliabilitySnapshot, ReliabilitySnapshotQuery } from './reliability.js';
import type {
  CancelReservationInput,
  CreateReservationInput,
  CreateReservationOptions,
  ListReservationsQuery,
  Reservation,
} from './reservations.js';
import type { SearchQuery, SearchResultPage } from './search.js';

/**
 * Service interfaces implemented twice: by the in-browser demo adapter and by the HTTP adapter
 * that talks to the local NestJS API. UI code depends only on these.
 *
 * Every method rejects with `ServiceError` (never a raw `Error`) and honours `signal`. The one
 * exception is cancellation by the caller: when the caller's own `signal` aborts, the call rejects
 * with `signal.reason` (an `AbortError`), exactly as `fetch` does, because nothing failed.
 */
export interface MarketplaceService {
  /** Filter, sort and cursor-paginate stays. `VALIDATION_FAILED` on an invalid query or cursor. */
  searchStays(query: SearchQuery, options?: CallOptions): Promise<SearchResultPage>;
  /** `NOT_FOUND` for an unknown id. */
  getStay(accommodationId: string, options?: CallOptions): Promise<AccommodationDetail>;
  /** Per-room availability and price for a stay. Read-only; safe to retry. */
  checkAvailability(
    request: AvailabilityRequest,
    options?: CallOptions,
  ): Promise<AvailabilityResponse>;
}

export interface ReservationService {
  /**
   * Creates a confirmed reservation. Same `idempotencyKey` + same input returns the original
   * reservation; same key + different input rejects with `IDEMPOTENCY_KEY_REUSED`.
   * Rejects with `NOT_AVAILABLE` or `RESERVATION_CONFLICT` when inventory is gone.
   */
  createReservation(
    input: CreateReservationInput,
    options: CreateReservationOptions,
  ): Promise<Reservation>;
  cancelReservation(input: CancelReservationInput, options?: CallOptions): Promise<Reservation>;
  /** Newest first. */
  listReservations(query: ListReservationsQuery, options?: CallOptions): Promise<Reservation[]>;
}

export interface EventService {
  /** At-least-once ingestion; events are deduplicated by `eventId`. */
  track(events: readonly ProductEvent[], options?: CallOptions): Promise<TrackResult>;
  /** Oldest first. */
  list(query: EventListQuery, options?: CallOptions): Promise<ProductEvent[]>;
}

export interface ExperimentService {
  listExperiments(options?: CallOptions): Promise<ExperimentDefinition[]>;
  getExperimentStatus(key: string, options?: CallOptions): Promise<ExperimentStatusInfo>;
  setExperimentStatus(
    input: SetExperimentStatusInput,
    options?: CallOptions,
  ): Promise<ExperimentStatusInfo>;
}

/**
 * Reliability metrics for the dashboard, read through the same contract in both modes. The
 * demo serves `measured-browser` from this browser's telemetry and rejects
 * `measured-local-api` with `UNAVAILABLE`; local mode adds `measured-local-api` from the API.
 */
export interface MetricsService {
  /** `VALIDATION_FAILED` on a bad query, `UNAVAILABLE` for a source this build cannot serve. */
  getReliabilitySnapshot(
    query: ReliabilitySnapshotQuery,
    options?: CallOptions,
  ): Promise<ReliabilitySnapshot>;
  /** Deletes the measurements of one source that this client may delete (its own). */
  clearMeasurements(
    query: Pick<ReliabilitySnapshotQuery, 'source'>,
    options?: CallOptions,
  ): Promise<void>;
}

/** What the web app's service context provides. One implementation per mode. */
export interface ServiceContainer {
  marketplace: MarketplaceService;
  reservations: ReservationService;
  events: EventService;
  experiments: ExperimentService;
  metrics: MetricsService;
}

export const APP_MODES = ['demo', 'local'] as const;
export type AppMode = (typeof APP_MODES)[number];
