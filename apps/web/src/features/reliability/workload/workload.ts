import { DEFAULT_SEARCH_QUERY, type IsoDate, type ServiceContainer } from '@stopover/contracts';
import { addDays, createRng } from '@stopover/domain';

/**
 * A browser workload: drives the real platform services (so telemetry, the cache, deadlines,
 * retries and any failure scenario all apply) with a fixed mix of requests, to fill the
 * dashboard. What it measures is this browser running a simulated backend: not a benchmark.
 *
 * Open loop: request i starts at i × duration / N whatever happened to earlier ones, the way
 * real users arrive. Waiting for each answer before sending the next (closed loop) would send
 * fewer requests exactly when the backend is slow and hide the slowness ("coordinated
 * omission"). A cap on requests in flight protects the browser; requests over it are skipped
 * and counted, never queued.
 */
export interface WorkloadSettings {
  requests: number;
  durationS: number;
  seed: number;
}

export const DEFAULT_WORKLOAD: WorkloadSettings = { requests: 300, durationS: 60, seed: 1 };
export const WORKLOAD_LIMITS = { requests: [10, 2_000], durationS: [5, 300] } as const;
export const MAX_IN_FLIGHT = 24;

export type WorkloadKind = 'search' | 'stay' | 'availability' | 'booking';

export const WORKLOAD_MIX: readonly { kind: WorkloadKind; share: number; label: string }[] = [
  { kind: 'search', share: 0.6, label: 'Searches' },
  { kind: 'stay', share: 0.2, label: 'Stay details' },
  { kind: 'availability', share: 0.15, label: 'Availability checks' },
  { kind: 'booking', share: 0.05, label: 'Bookings (check, reserve, cancel)' },
];

/**
 * Reservations made by the workload belong to this anonymous id, so they never appear in your
 * trips. Each is cancelled straight away, which returns its unit to the inventory.
 */
export const WORKLOAD_PARTICIPANT_ID = '7e57e57e-0000-4000-8000-00000000f00d';

/** Five cities and a dozen stays: repeated queries are what a cache is for. */
export const WORKLOAD_CITIES = ['Lisbon', 'Paris', 'Vienna', 'Rome', 'Berlin'] as const;
export const WORKLOAD_STAYS = [
  'lis-001',
  'lis-003',
  'par-002',
  'par-004',
  'vie-001',
  'vie-003',
  'rom-002',
  'rom-004',
  'ber-001',
  'ber-003',
  'ams-002',
  'ath-001',
] as const;

export interface WorkloadStep {
  /** Offset from the start, ms. */
  at: number;
  kind: WorkloadKind;
  city: string;
  stayId: string;
  checkIn: IsoDate;
  checkOut: IsoDate;
}

/** The same settings and day always give the same requests in the same order. */
export function planWorkload(settings: WorkloadSettings, today: IsoDate): WorkloadStep[] {
  const rng = createRng(settings.seed);
  const interval = (settings.durationS * 1_000) / settings.requests;
  const windows = [
    [21, 3],
    [45, 2],
  ] as const;
  return Array.from({ length: settings.requests }, (_, i) => {
    const roll = rng.next();
    let acc = 0;
    const kind = WORKLOAD_MIX.find((m) => (acc += m.share) > roll)?.kind ?? 'search';
    const [offset, nights] = rng.pick(windows);
    const checkIn = addDays(today, offset);
    return {
      at: Math.round(i * interval),
      kind,
      city: rng.pick(WORKLOAD_CITIES),
      stayId: rng.pick(WORKLOAD_STAYS),
      checkIn,
      checkOut: addDays(checkIn, nights),
    };
  });
}

export interface WorkloadProgress {
  planned: number;
  started: number;
  finished: number;
  /** Steps whose last call rejected (any error, including correct answers such as sold out). */
  failed: number;
  skipped: number;
  running: boolean;
  stopped: boolean;
}

type Services = Pick<ServiceContainer, 'marketplace' | 'reservations'>;

async function runStep(
  services: Services,
  step: WorkloadStep,
  signal: AbortSignal,
  newKey: () => string,
): Promise<void> {
  const stay = { checkIn: step.checkIn, checkOut: step.checkOut, guests: 2 };
  switch (step.kind) {
    case 'search':
      await services.marketplace.searchStays(
        { ...DEFAULT_SEARCH_QUERY, destination: step.city, ...stay },
        { signal },
      );
      return;
    case 'stay':
      await services.marketplace.getStay(step.stayId, { signal });
      return;
    case 'availability':
      await services.marketplace.checkAvailability(
        { accommodationId: step.stayId, ...stay },
        { signal },
      );
      return;
    case 'booking': {
      const availability = await services.marketplace.checkAvailability(
        { accommodationId: step.stayId, ...stay },
        { signal },
      );
      const room = availability.rooms.find((r) => r.status === 'available' && r.price);
      if (!room?.price) return;
      const reservation = await services.reservations.createReservation(
        {
          participantId: WORKLOAD_PARTICIPANT_ID,
          accommodationId: step.stayId,
          roomTypeId: room.roomTypeId,
          ...stay,
          expectedTotalCents: room.price.totalCents,
        },
        { idempotencyKey: newKey(), signal },
      );
      await services.reservations.cancelReservation(
        { reservationId: reservation.id, participantId: WORKLOAD_PARTICIPANT_ID },
        { signal },
      );
    }
  }
}

/**
 * Cancels workload reservations that are still confirmed, for example after a timeout whose
 * reservation was saved but whose answer never came. Best effort.
 */
export async function cleanUpWorkload(services: Services): Promise<number> {
  try {
    const left = (
      await services.reservations.listReservations({ participantId: WORKLOAD_PARTICIPANT_ID })
    ).filter((r) => r.status === 'confirmed');
    await Promise.allSettled(
      left.map((r) =>
        services.reservations.cancelReservation({
          reservationId: r.id,
          participantId: WORKLOAD_PARTICIPANT_ID,
        }),
      ),
    );
    return left.length;
  } catch {
    return 0;
  }
}

export interface RunOptions {
  signal: AbortSignal;
  onProgress: (progress: WorkloadProgress) => void;
  newKey: () => string;
  maxInFlight?: number;
  /** Injectable for tests. */
  setTimer?: (fn: () => void, ms: number) => unknown;
}

export function runWorkload(
  services: Services,
  plan: readonly WorkloadStep[],
  { signal, onProgress, newKey, maxInFlight = MAX_IN_FLIGHT, setTimer = setTimeout }: RunOptions,
): Promise<WorkloadProgress> {
  const progress: WorkloadProgress = {
    planned: plan.length,
    started: 0,
    finished: 0,
    failed: 0,
    skipped: 0,
    running: true,
    stopped: false,
  };
  let inFlight = 0;
  const report = () => onProgress({ ...progress });
  return new Promise((resolve) => {
    const finish = () => {
      if (!progress.running) return;
      progress.running = false;
      progress.stopped = signal.aborted;
      report();
      resolve({ ...progress });
    };
    const maybeDone = () => {
      if (inFlight === 0 && progress.started + progress.skipped === plan.length) finish();
    };
    // Stopping ends the run at once: calls in flight are aborted by the platform (their signal
    // is this one) and are excluded from the SLIs as abandoned.
    signal.addEventListener('abort', () => {
      progress.skipped += plan.length - progress.started - progress.skipped;
      finish();
    });
    if (plan.length === 0) finish();
    const start = performance.now();
    for (const step of plan) {
      setTimer(
        () => {
          if (signal.aborted) return;
          if (inFlight >= maxInFlight) {
            progress.skipped++;
            report();
            maybeDone();
            return;
          }
          inFlight++;
          progress.started++;
          report();
          runStep(services, step, signal, newKey)
            .catch(() => {
              if (!signal.aborted) progress.failed++;
            })
            .finally(() => {
              inFlight--;
              progress.finished++;
              if (!progress.running) return;
              report();
              maybeDone();
            });
        },
        Math.max(0, step.at - (performance.now() - start)),
      );
    }
  });
}
