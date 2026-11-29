import type { ExperimentDefinition, ProductEvent, Variant } from '@stopover/contracts';
import { createRng, type Rng } from '@stopover/domain';
import { bucketsFor, isEnrolled, variantForBucket } from './assignment.js';
import { formatIsoInstant } from './time.js';

/**
 * Seeded experiment simulator. Everything it produces is SIMULATED: events carry
 * `source: 'simulated'` and must never be analysed together with demo interactions.
 *
 * Model, per visitor who reaches the search results:
 *   the search that rendered the results (always; it happens before the exposure)
 *   → exposure, if enrolled (assignment uses the real hash on a generated participant id)
 *   → refines the search             P(search)
 *   → opens a stay                   P(view | search)
 *   → reserves                       P(reserve | view)
 *   → cancels days later             P(cancel | reserve)
 * Each refined search re-renders the results and logs another exposure with a fresh event id,
 * like a client that does not dedupe, so the analysis's own first-exposure rule is exercised.
 * Visitors outside the traffic allocation behave like the control and log no exposure.
 *
 * Optional data problems, to show that the analysis detects them:
 * - `lostExposures`: a share of one variant's participants never log an exposure (their
 *   behaviour events still arrive): a sample ratio mismatch;
 * - `duplicateShare`: events delivered twice with the same event id;
 * - `crossoverShare`: participants also exposed to another variant (an assignment bug).
 */
export interface StepProbabilities {
  search: number;
  view: number;
  reserve: number;
  cancel: number;
}

export interface SimulationConfig {
  seed: number;
  /** Visitors who reach the search results during the run. */
  visitors: number;
  trafficAllocationBps: number;
  /** Variant weights in bps, summing to 10 000. Defaults to the definition's. */
  weightsBps?: Readonly<Record<string, number>>;
  probabilities: Readonly<Record<string, StepProbabilities>>;
  lostExposures?: { variantKey: string; share: number } | null;
  duplicateShare?: number;
  crossoverShare?: number;
  /** Run length in days (default 14) from `startAt` (default 2026-11-02T08:00:00Z). */
  days?: number;
  startAt?: string;
}

export interface SimulationResult {
  /** The definition the simulated run used: the experiment with the simulated allocation. */
  definition: ExperimentDefinition;
  events: ProductEvent[];
  truth: {
    visitors: number;
    enrolled: number;
    /** Assigned per variant before any injected data loss. */
    assigned: Record<string, number>;
    lostExposureParticipants: number;
    duplicatedEvents: number;
    crossoverParticipants: number;
    /** P(reserve) per exposed participant implied by the step probabilities. */
    impliedConversion: Record<string, number>;
  };
}

const DAY_MS = 86_400_000;
const DEFAULT_START = '2026-11-02T08:00:00.000Z';
const DESTINATIONS = [
  'Amsterdam',
  'Athens',
  'Berlin',
  'Lisbon',
  'Paris',
  'Prague',
  'Rome',
  'Vienna',
] as const;

const HEX_CODES = Array.from('0123456789abcdef', (c) => c.charCodeAt(0));
const DASH = '-'.charCodeAt(0);
const uuidCodes: number[] = new Array<number>(36).fill(DASH);

/**
 * A version-4-shaped UUID from the seeded generator (deterministic, not random). Built from char
 * codes in one `String.fromCharCode` call so the result is a flat string: tens of thousands of
 * concatenated strings would be flattened later, inside the analysis, at a real cost.
 */
function seededUuid(rng: Rng): string {
  let position = 0;
  for (let w = 0; w < 4; w++) {
    let value = Math.floor(rng.next() * 0x1_0000_0000);
    for (let nibble = 0; nibble < 8; nibble++) {
      if (position === 8 || position === 13 || position === 18 || position === 23) position++;
      let digit = (value >>> 28) & 0xf;
      value = (value << 4) >>> 0;
      if (position === 14) digit = 4; // version
      if (position === 19) digit = (digit & 0x3) | 0x8; // RFC 9562 variant
      uuidCodes[position++] = HEX_CODES[digit]!;
    }
  }
  return String.fromCharCode.apply(null, uuidCodes);
}

function validateProbability(value: number, label: string): void {
  if (!(value >= 0 && value <= 1)) throw new RangeError(`${label} must be in [0, 1], got ${value}`);
}

export function impliedConversion(p: StepProbabilities): number {
  return p.search * p.view * p.reserve;
}

/** The experiment as the simulated run configured it (allocation, weights, running). */
export function simulatedDefinition(
  base: ExperimentDefinition,
  config: Pick<SimulationConfig, 'trafficAllocationBps' | 'weightsBps' | 'startAt'>,
): ExperimentDefinition {
  const variants: Variant[] = base.variants.map((v) => ({
    ...v,
    weightBps: config.weightsBps?.[v.key] ?? v.weightBps,
  }));
  const sum = variants.reduce((s, v) => s + v.weightBps, 0);
  if (sum !== 10_000) throw new RangeError(`Variant weights must sum to 10 000 bps, got ${sum}`);
  if (
    !Number.isInteger(config.trafficAllocationBps) ||
    config.trafficAllocationBps < 0 ||
    config.trafficAllocationBps > 10_000
  ) {
    throw new RangeError('trafficAllocationBps must be an integer in [0, 10 000]');
  }
  return {
    ...base,
    status: 'running',
    trafficAllocationBps: config.trafficAllocationBps,
    variants,
    startedAt: config.startAt ?? DEFAULT_START,
    stoppedAt: null,
  };
}

export function simulate(base: ExperimentDefinition, config: SimulationConfig): SimulationResult {
  if (!Number.isInteger(config.visitors) || config.visitors < 0 || config.visitors > 500_000) {
    throw new RangeError('visitors must be an integer in [0, 500 000]');
  }
  const definition = simulatedDefinition(base, config);
  const control = definition.variants.find((v) => v.isControl)!;
  for (const variant of definition.variants) {
    const p = config.probabilities[variant.key];
    if (!p) throw new RangeError(`No step probabilities for variant "${variant.key}"`);
    for (const step of ['search', 'view', 'reserve', 'cancel'] as const) {
      validateProbability(p[step], `${variant.key}.${step}`);
    }
  }
  const lost = config.lostExposures ?? null;
  const duplicateShare = config.duplicateShare ?? 0;
  const crossoverShare = config.crossoverShare ?? 0;
  if (lost) validateProbability(lost.share, 'lostExposures.share');
  validateProbability(duplicateShare, 'duplicateShare');
  validateProbability(crossoverShare, 'crossoverShare');

  const days = config.days ?? 14;
  const start = Date.parse(config.startAt ?? DEFAULT_START);
  // Separate streams so that, for example, turning on duplicates does not change who converts.
  const ids = createRng(config.seed);
  const behaviour = createRng((config.seed ^ 0x5bd1e995) >>> 0);
  const problems = createRng((config.seed ^ 0x27d4eb2f) >>> 0);

  const events: ProductEvent[] = [];
  const assigned: Record<string, number> = Object.fromEntries(
    definition.variants.map((v) => [v.key, 0]),
  );
  let enrolled = 0;
  let lostExposureParticipants = 0;
  let crossoverParticipants = 0;
  let duplicatedEvents = 0;

  const push = (event: ProductEvent) => {
    events.push(event);
    if (duplicateShare > 0 && problems.chance(duplicateShare)) {
      events.push({ ...event });
      duplicatedEvents++;
    }
  };
  const source = 'simulated' as const;

  for (let i = 0; i < config.visitors; i++) {
    const participantId = seededUuid(ids);
    const arrival = start + Math.floor(behaviour.next() * days * DAY_MS);
    const buckets = bucketsFor(definition, participantId);
    const inExperiment = isEnrolled(buckets.allocation, definition.trafficAllocationBps);
    const variant = inExperiment ? variantForBucket(definition.variants, buckets.variant) : control;
    const p = config.probabilities[variant.key]!;
    if (inExperiment) {
      enrolled++;
      assigned[variant.key] = (assigned[variant.key] ?? 0) + 1;
    }
    const losesExposure =
      inExperiment &&
      lost !== null &&
      lost.variantKey === variant.key &&
      problems.chance(lost.share);
    if (losesExposure) lostExposureParticipants++;
    const logsExposure = inExperiment && !losesExposure;

    const destination = DESTINATIONS[i % DESTINATIONS.length]!;
    const search = (at: number) =>
      push({
        eventId: seededUuid(ids),
        participantId,
        occurredAt: formatIsoInstant(at),
        source,
        type: 'search_performed',
        properties: {
          destination,
          checkIn: null,
          checkOut: null,
          guests: 2,
          sort: 'recommended',
          filterCount: 0,
          resultCount: 12,
        },
      });
    const expose = (at: number, variantKey: string) =>
      push({
        eventId: seededUuid(ids),
        participantId,
        occurredAt: formatIsoInstant(at),
        source,
        type: 'experiment_exposure',
        properties: { experimentKey: definition.key, variantKey, surface: 'search-results' },
      });

    search(arrival);
    if (logsExposure) expose(arrival + 400, variant.key);
    if (logsExposure && crossoverShare > 0 && problems.chance(crossoverShare)) {
      const other = definition.variants.find((v) => v.key !== variant.key)!;
      expose(arrival + 5_000, other.key);
      crossoverParticipants++;
    }

    if (!behaviour.chance(p.search)) continue;
    const searchedAt = arrival + 30_000 + Math.floor(behaviour.next() * 270_000);
    search(searchedAt);
    if (logsExposure) expose(searchedAt + 400, variant.key);

    if (!behaviour.chance(p.view)) continue;
    const viewedAt = searchedAt + 20_000 + Math.floor(behaviour.next() * 600_000);
    const stay = 1 + Math.floor(behaviour.next() * 96);
    const accommodationId = `sim-stay-${stay}`;
    push({
      eventId: seededUuid(ids),
      participantId,
      occurredAt: formatIsoInstant(viewedAt),
      source,
      type: 'stay_viewed',
      properties: { accommodationId, resultPosition: 1 + Math.floor(behaviour.next() * 12) },
    });

    if (!behaviour.chance(p.reserve)) continue;
    const reservedAt = viewedAt + 60_000 + Math.floor(behaviour.next() * 1_200_000);
    const reservationId = seededUuid(ids);
    const nightCount = 1 + Math.floor(behaviour.next() * 5);
    const totalCents = nightCount * (9_000 + Math.floor(behaviour.next() * 16_000));
    push({
      eventId: seededUuid(ids),
      participantId,
      occurredAt: formatIsoInstant(reservedAt),
      source,
      type: 'reservation_created',
      properties: {
        reservationId,
        accommodationId,
        roomTypeId: `${accommodationId}-r1`,
        nightCount,
        totalCents,
      },
    });

    if (!behaviour.chance(p.cancel)) continue;
    push({
      eventId: seededUuid(ids),
      participantId,
      occurredAt: formatIsoInstant(reservedAt + DAY_MS + Math.floor(behaviour.next() * 9 * DAY_MS)),
      source,
      type: 'reservation_cancelled',
      properties: { reservationId, refundCents: totalCents },
    });
  }

  return {
    definition,
    events,
    truth: {
      visitors: config.visitors,
      enrolled,
      assigned,
      lostExposureParticipants,
      duplicatedEvents,
      crossoverParticipants,
      impliedConversion: Object.fromEntries(
        definition.variants.map((v) => [v.key, impliedConversion(config.probabilities[v.key]!)]),
      ),
    },
  };
}
