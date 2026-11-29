import {
  ServiceError,
  type AvailabilityRequest,
  type CreateReservationInput,
  type MeasuredOperation,
  type RequestRecord,
  type ServiceContainer,
} from '@stopover/contracts';
import { DAY_MS, simulateReliabilityHistory, summariseRequests } from '@stopover/domain';
import { catalog } from '@stopover/fixtures';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformProvider } from '@/platform';
import { fakePlatform } from '../../../test/fake-platform';
import { burn, duration, ms, percent } from './copy';
import { ReliabilityDashboard } from './dashboard/reliability-dashboard';
import {
  alertLog,
  burnDown,
  DEFAULT_SLO_SETTINGS,
  evaluateSlos,
  measuredFrame,
  plateFor,
  simulatedFrame,
} from './model';
import {
  planWorkload,
  runWorkload,
  WORKLOAD_CITIES,
  WORKLOAD_MIX,
  WORKLOAD_PARTICIPANT_ID,
  WORKLOAD_STAYS,
} from './workload/workload';

const NOW = 1_800_000_000_000;

function record(
  operation: MeasuredOperation,
  secondsAgo: number,
  outcome: RequestRecord['outcome'] = 'ok',
  errorCode: RequestRecord['errorCode'] = null,
  durationMs = 120,
): RequestRecord {
  return {
    id: `${secondsAgo}-${Math.random()}`,
    operation,
    startedAt: NOW - secondsAgo * 1_000,
    durationMs,
    outcome,
    errorCode,
    cache: null,
    attempts: 1,
    retriedOn: [],
    faults: [],
    source: 'measured-browser',
  };
}

function snapshotOf(records: RequestRecord[]) {
  return summariseRequests(records, {
    source: 'measured-browser',
    from: NOW - 3_600_000,
    to: NOW + 1,
    bucketMs: 5_000,
    generatedAt: NOW,
  });
}

describe('formatting', () => {
  it('says what it means', () => {
    expect(percent(0.9951)).toBe('99.51%');
    expect(percent(null)).toBe('no data');
    expect(ms(212.4)).toBe('212 ms');
    expect(ms(1_310)).toBe('1.31 s');
    expect(duration(12_096_000)).toBe('3 h 21 min 36 s');
    expect(duration(28 * DAY_MS)).toBe('28 days');
    expect(duration(0)).toBe('0 s');
    expect(burn(13.44)).toBe('13×');
    expect(burn(0.933)).toBe('0.93×');
    expect(burn(null)).toBe('no data');
  });
});

describe('measured view model', () => {
  it('evaluates the four objectives over the compressed window', () => {
    // 200 searches in the last minute, 2 failed; one stale search 20 h ago is outside the
    // compressed 28-day window (11 h 12 min).
    const records = [
      ...Array.from({ length: 198 }, (_, i) => record('searchStays', i % 60)),
      record('searchStays', 3, 'error', 'UNAVAILABLE'),
      record('searchStays', 2, 'error', 'TIMEOUT'),
      record('searchStays', 20 * 3_600, 'error', 'UNAVAILABLE'),
      record('createReservation', 10, 'error', 'RESERVATION_CONFLICT'),
    ];
    const snapshot = summariseRequests(records, {
      source: 'measured-browser',
      from: NOW - DAY_MS,
      to: NOW + 1,
      bucketMs: 5_000,
      generatedAt: NOW,
    });
    const frame = measuredFrame(snapshot, DEFAULT_SLO_SETTINGS);
    expect(frame.windowStart).toBe(NOW - (28 * DAY_MS) / 60);
    const views = evaluateSlos(snapshot, DEFAULT_SLO_SETTINGS, frame);
    const search = views.find((v) => v.service === 'search' && v.kind === 'availability')!;
    expect(search.counts).toEqual({ good: 198, valid: 200 });
    expect(search.evaluation.budget.allowedBad).toBeCloseTo(1, 10);
    expect(search.evaluation.met).toBe(false);
    // A conflict is a correct answer: reservations stay at 100 %.
    const reservations = views.find(
      (v) => v.service === 'reservations' && v.kind === 'availability',
    )!;
    expect(reservations.evaluation.sli).toBe(1);
  });

  it('pages when the compressed hour and five minutes both burn fast', () => {
    const records = [
      ...Array.from({ length: 40 }, (_, i) => record('searchStays', 59 - i)),
      ...Array.from({ length: 10 }, (_, i) => record('searchStays', i % 4, 'error', 'UNAVAILABLE')),
    ];
    const snapshot = snapshotOf(records);
    const views = evaluateSlos(
      snapshot,
      DEFAULT_SLO_SETTINGS,
      measuredFrame(snapshot, DEFAULT_SLO_SETTINGS),
    );
    const search = views.find((v) => v.service === 'search' && v.kind === 'availability')!;
    expect(search.firing?.rule.id).toBe('fast-burn');
    const plate = plateFor(views);
    expect(plate.tone).toBe('critical');
    expect(plate.title).toMatch(/^Paging: Search availability is burning its budget/);
  });

  it('needs a minimum of requests before anything pages', () => {
    const snapshot = snapshotOf([record('searchStays', 1, 'error', 'UNAVAILABLE')]);
    const views = evaluateSlos(
      snapshot,
      DEFAULT_SLO_SETTINGS,
      measuredFrame(snapshot, DEFAULT_SLO_SETTINGS),
    );
    expect(views.find((v) => v.service === 'search')!.firing).toBeNull();
    expect(plateFor(views).title).toBe('Search availability: error budget spent');
  });

  it('says so when nothing has been measured', () => {
    const snapshot = snapshotOf([]);
    const views = evaluateSlos(
      snapshot,
      DEFAULT_SLO_SETTINGS,
      measuredFrame(snapshot, DEFAULT_SLO_SETTINGS),
    );
    expect(plateFor(views).tone).toBe('idle');
  });
});

describe('simulated view model', () => {
  const history = simulateReliabilityHistory({ now: Date.UTC(2026, 10, 29, 12) });

  it('burns the reservations budget down to about a tenth', () => {
    const frame = simulatedFrame(history.snapshot, DEFAULT_SLO_SETTINGS);
    const reservations = history.snapshot.services.find((s) => s.service === 'reservations')!;
    const curve = burnDown(reservations, 'availability', 0.999, frame);
    expect(curve.points[0]).toEqual({ t: frame.windowStart, remaining: 1 });
    expect(curve.points).toHaveLength(28 * 24 + 1);
    const remaining = curve.points.map((p) => p.remaining);
    // Monotone: a fixed window's budget only goes down.
    expect(remaining.every((r, i) => i === 0 || r <= remaining[i - 1]! + 1e-12)).toBe(true);
    expect(remaining.at(-1)!).toBeGreaterThan(0);
    expect(remaining.at(-1)!).toBeLessThan(0.25);
    expect(curve.allowedBad).toBeCloseTo(0.001 * curve.totalValid, 6);
  });

  it('logs the outage page and evaluates a shorter window over its last days', () => {
    const frame = simulatedFrame(history.snapshot, DEFAULT_SLO_SETTINGS);
    const reservations = history.snapshot.services.find((s) => s.service === 'reservations')!;
    const log = alertLog(reservations, 'availability', 0.999, frame, history.snapshot.bucketMs);
    const outage = history.incidents.find((i) => i.id === 'reservations-outage')!;
    expect(
      log.some((a) => a.ruleId === 'fast-burn' && Math.abs(a.firedAt - outage.start) < 600_000),
    ).toBe(true);
    const week = simulatedFrame(history.snapshot, { ...DEFAULT_SLO_SETTINGS, windowDays: 7 });
    expect(week.windowStart).toBe(history.snapshot.to - 7 * DAY_MS);
    const thirty = simulatedFrame(history.snapshot, { ...DEFAULT_SLO_SETTINGS, windowDays: 30 });
    expect(thirty.windowStart).toBe(history.snapshot.from);
  });
});

describe('workload', () => {
  it('only uses stays and cities that exist', () => {
    const ids = new Set(catalog.accommodations.map((a) => a.id));
    const cities = new Set(catalog.destinations.map((d) => d.name));
    for (const id of WORKLOAD_STAYS) expect(ids.has(id)).toBe(true);
    for (const city of WORKLOAD_CITIES) expect(cities.has(city)).toBe(true);
  });

  it('plans the same requests for the same seed, spread evenly, in roughly the stated mix', () => {
    const settings = { requests: 1_000, durationS: 100, seed: 4 };
    const plan = planWorkload(settings, '2027-01-10');
    expect(planWorkload(settings, '2027-01-10')).toEqual(plan);
    expect(plan[1]!.at - plan[0]!.at).toBe(100);
    expect(plan.at(-1)!.at).toBe(99_900);
    for (const { kind, share } of WORKLOAD_MIX) {
      const observed = plan.filter((s) => s.kind === kind).length / plan.length;
      expect(Math.abs(observed - share)).toBeLessThan(0.04);
    }
  });

  it('drives the services open-loop and books only as the workload participant', async () => {
    const calls: string[] = [];
    const created: string[] = [];
    const services = fakePlatform({
      marketplace: {
        searchStays: vi.fn(() => {
          calls.push('search');
          return Promise.reject(new ServiceError('UNAVAILABLE', 'down'));
        }),
        getStay: vi.fn(() => {
          calls.push('stay');
          return new Promise<never>(() => undefined); // never answers: open loop keeps going
        }),
        checkAvailability: vi.fn((request: AvailabilityRequest) => {
          calls.push('availability');
          return Promise.resolve({
            accommodationId: request.accommodationId,
            checkIn: request.checkIn,
            checkOut: request.checkOut,
            guests: 2,
            nightCount: 1,
            freeCancellationUntil: null,
            rooms: [
              {
                roomTypeId: 'r1',
                roomTypeName: 'Room',
                maxGuests: 2,
                status: 'available',
                unitsAvailable: 1,
                price: { totalCents: 100 },
              },
            ],
          } as unknown as Awaited<
            ReturnType<ServiceContainer['marketplace']['checkAvailability']>
          >);
        }),
      },
      reservations: {
        createReservation: vi.fn((input: CreateReservationInput) => {
          created.push(input.participantId);
          return Promise.resolve({ id: 'res-1' } as Awaited<
            ReturnType<ServiceContainer['reservations']['createReservation']>
          >);
        }),
        cancelReservation: vi.fn(() =>
          Promise.resolve(
            {} as Awaited<ReturnType<ServiceContainer['reservations']['cancelReservation']>>,
          ),
        ),
      },
    }).services;
    const plan = planWorkload({ requests: 60, durationS: 1, seed: 2 }, '2027-01-10');
    const controller = new AbortController();
    const progress = vi.fn();
    const pending = runWorkload(services, plan, {
      signal: controller.signal,
      onProgress: progress,
      newKey: () => 'workload-key-1',
      maxInFlight: 100,
      setTimer: (fn) => fn(),
    });
    setTimeout(() => controller.abort(), 20);
    const result = await pending;
    expect(result.started).toBe(60 - result.skipped);
    expect(calls.filter((c) => c === 'stay').length).toBe(
      plan.filter((s) => s.kind === 'stay').length,
    );
    expect(result.failed).toBeGreaterThan(0);
    expect(created.every((id) => id === WORKLOAD_PARTICIPANT_ID)).toBe(true);
    expect(result.stopped).toBe(true);
  });

  it('skips, never queues, requests beyond the in-flight cap', async () => {
    const services = fakePlatform({
      marketplace: {
        searchStays: vi.fn(() => new Promise<never>(() => undefined)),
        getStay: vi.fn(() => new Promise<never>(() => undefined)),
        checkAvailability: vi.fn(() => new Promise<never>(() => undefined)),
      },
    }).services;
    const plan = planWorkload({ requests: 20, durationS: 1, seed: 3 }, '2027-01-10');
    const controller = new AbortController();
    const pending = runWorkload(services, plan, {
      signal: controller.signal,
      onProgress: () => undefined,
      newKey: () => 'k',
      maxInFlight: 5,
      setTimer: (fn) => fn(),
    });
    controller.abort();
    const result = await pending;
    expect(result.started).toBe(5);
    expect(result.skipped).toBe(15);
  });
});

describe('ReliabilityDashboard', () => {
  // The selected tab lives in the URL hash; start every test on the default tab.
  beforeEach(() => window.history.replaceState(null, '', window.location.pathname));

  it('reads measured metrics through the contract and shows the objectives, sources and disclaimer', async () => {
    const snapshot = snapshotOf([
      record('searchStays', 0),
      ...Array.from({ length: 49 }, (_, i) => record('searchStays', 10 + i * 2)),
      record('searchStays', 11, 'error', 'NOT_AVAILABLE'),
    ]);
    const getReliabilitySnapshot = vi.fn(() => Promise.resolve(snapshot));
    render(
      <PlatformProvider platform={fakePlatform({ metrics: { getReliabilitySnapshot } })}>
        <ReliabilityDashboard />
      </PlatformProvider>,
    );
    expect(
      await screen.findByText('Both measured objectives met', {}, { timeout: 5_000 }),
    ).toBeVisible();
    expect(getReliabilitySnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'measured-browser', bucketMs: 5_000 }),
      expect.anything(),
    );
    expect(screen.getAllByText('measured-browser').length).toBeGreaterThan(2);
    expect(
      screen.getAllByText(
        /Demo windows and synthetic workloads do not establish production reliability/,
      ).length,
    ).toBeGreaterThan(0);
    const explainer = screen.getByRole('region', { name: /Three words/ });
    expect(within(explainer).getByText(/51 of 51: 100.00%/)).toBeVisible();
    // The newest record is alone in its bucket and sits on the current bucket's start.
    const chart = screen.getByRole('img', { name: /^Search latency over time/ });
    const svg = chart.querySelector('svg')!;
    const newest = Math.max(
      ...Array.from(svg.querySelectorAll('circle'), (marker) => Number(marker.getAttribute('cx'))),
    );
    expect(newest).toBeGreaterThan(0);
    expect(newest).toBeLessThanOrEqual(Number(svg.getAttribute('width')) - 16);
  });

  it('asks for the local API source through the same contract and shows the answer', async () => {
    const getReliabilitySnapshot = vi.fn((query: { source: string }) =>
      query.source === 'measured-local-api'
        ? Promise.reject(new ServiceError('UNAVAILABLE', 'Available in local mode.'))
        : Promise.resolve(snapshotOf([])),
    );
    render(
      <PlatformProvider platform={fakePlatform({ metrics: { getReliabilitySnapshot } })}>
        <ReliabilityDashboard />
      </PlatformProvider>,
    );
    await userEvent.click(screen.getByRole('tab', { name: /Local API/ }));
    expect(
      await screen.findByText('Available in local mode.', {}, { timeout: 5_000 }),
    ).toBeVisible();
  });

  it('lets an objective be edited and re-evaluates', async () => {
    const snapshot = snapshotOf([
      ...Array.from({ length: 99 }, (_, i) => record('searchStays', i % 50)),
      record('searchStays', 1, 'error', 'INTERNAL'),
    ]);
    render(
      <PlatformProvider
        platform={fakePlatform({
          metrics: { getReliabilitySnapshot: vi.fn(() => Promise.resolve(snapshot)) },
        })}
      >
        <ReliabilityDashboard />
      </PlatformProvider>,
    );
    // Role queries with names are slow on a page this size in happy-dom: wait on text first.
    await screen.findByText('Search objectives', {}, { timeout: 5_000 });
    const search = screen.getByRole('region', { name: 'Search objectives' });
    const availability = within(search).getByRole('article', { name: 'Availability objective' });
    expect(within(availability).getByText('Not met')).toBeVisible();
    const input = within(availability).getByLabelText('Objective');
    await userEvent.clear(input);
    await userEvent.type(input, '99');
    expect(within(availability).getByText('Met')).toBeVisible();
  });
});
