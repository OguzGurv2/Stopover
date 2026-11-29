import {
  productEventSchema,
  type EventSource,
  type ExperimentDefinition,
  type ProductEvent,
} from '@stopover/contracts';
import { parseIsoInstant } from '../time.js';

/**
 * From raw events to one outcome per participant (ADR 0003).
 *
 * The unit of analysis is the participant, the unit of randomisation. Counting events instead
 * (two reservations from one guest as two conversions) would treat repeated actions of one
 * person as independent trials and understate the variance.
 *
 * Every event passed in ends up in exactly one bucket of `EventAccounting`, so the dashboard can
 * show that nothing was dropped silently. Rules, applied in this order:
 *  1. malformed: fails the event schema;
 *  2. duplicate: an `eventId` already seen (the first delivery is kept);
 *  3. other source: not the source being analysed (demo, simulated and API data never mix);
 *  4. outside the run: before the experiment's `startedAt` (an earlier run, which a restart
 *     leaves behind) or after its `stoppedAt` (the variant was no longer served);
 *  5. exposures to other experiments are set aside; exposures to a variant the definition does
 *     not have are excluded, and so is any participant who saw one;
 *  6. a participant exposed to more than one variant is an assignment inconsistency: all of
 *     their events are excluded and they are counted;
 *  7. the earliest exposure is the participant's entry point; later exposures to the same
 *     variant are repeats (counted, not used);
 *  8. other events of participants never exposed are excluded, and so are events before the
 *     participant's first exposure (the variant cannot have influenced them);
 *  9. a cancellation counts only for a reservation that itself counted.
 */
export interface EventAccounting {
  received: number;
  malformed: number;
  duplicates: number;
  otherSource: number;
  beforeStart: number;
  afterStop: number;
  otherExperiment: number;
  unknownVariant: number;
  inconsistent: number;
  repeatedExposures: number;
  withoutExposure: number;
  beforeExposure: number;
  unmatchedCancellations: number;
  /** Events that contributed to an outcome (first exposures included). */
  used: number;
}

export interface ParticipantOutcome {
  participantId: string;
  variantKey: string;
  /** Epoch ms of the first exposure. */
  exposedAt: number;
  searched: boolean;
  viewed: boolean;
  reserved: boolean;
  /** Cancelled at least one reservation that counted. */
  cancelled: boolean;
}

export interface PreparedExperimentData {
  /** Sorted by first exposure, then participant id (the order participants entered). */
  participants: ParticipantOutcome[];
  accounting: EventAccounting;
  /** Participants excluded because they were exposed to more than one variant. */
  inconsistentParticipants: number;
  /** Distinct participants who saw a variant the definition does not have. */
  unknownVariantParticipants: number;
}

export interface PrepareOptions {
  source: EventSource;
  /**
   * Validate every event against the contract schema (default). Pass `false` only for events
   * this code base constructed as typed `ProductEvent`s, namely the simulator's output, which a
   * test checks against the schema in full. Validation costs about 3 µs per event, which is the
   * difference between the dashboard recomputing while a slider moves and lagging behind it.
   * Demo interactions and anything read from storage or the network are always validated.
   */
  validate?: boolean;
}

function emptyAccounting(received: number): EventAccounting {
  return {
    received,
    malformed: 0,
    duplicates: 0,
    otherSource: 0,
    beforeStart: 0,
    afterStop: 0,
    otherExperiment: 0,
    unknownVariant: 0,
    inconsistent: 0,
    repeatedExposures: 0,
    withoutExposure: 0,
    beforeExposure: 0,
    unmatchedCancellations: 0,
    used: 0,
  };
}

interface Timed {
  event: ProductEvent;
  at: number;
}

interface ExposureState {
  variants: Set<string>;
  unknown: boolean;
  first: Timed | null;
  firstVariant: string | null;
  exposures: number;
}

export function prepareExperimentData(
  experiment: Pick<ExperimentDefinition, 'key' | 'variants' | 'startedAt' | 'stoppedAt'>,
  events: readonly unknown[],
  { source, validate = true }: PrepareOptions,
): PreparedExperimentData {
  const accounting = emptyAccounting(events.length);
  const variantKeys = new Set(experiment.variants.map((v) => v.key));
  const startAt = experiment.startedAt === null ? -Infinity : parseIsoInstant(experiment.startedAt);
  const stopAt = experiment.stoppedAt === null ? Infinity : parseIsoInstant(experiment.stoppedAt);

  // 1–4: validate, dedupe, source, run window.
  const seen = new Set<string>();
  const valid: Timed[] = [];
  for (const raw of events) {
    let event: ProductEvent;
    if (validate) {
      const parsed = productEventSchema.safeParse(raw);
      if (!parsed.success) {
        accounting.malformed++;
        continue;
      }
      event = parsed.data;
    } else {
      event = raw as ProductEvent;
    }
    if (seen.has(event.eventId)) {
      accounting.duplicates++;
      continue;
    }
    seen.add(event.eventId);
    if (event.source !== source) {
      accounting.otherSource++;
      continue;
    }
    const at = parseIsoInstant(event.occurredAt);
    if (at < startAt) {
      accounting.beforeStart++;
      continue;
    }
    if (at > stopAt) {
      accounting.afterStop++;
      continue;
    }
    valid.push({ event, at });
  }

  // 5: exposures per participant.
  const exposure = new Map<string, ExposureState>();
  const others: Timed[] = [];
  for (const item of valid) {
    const { event } = item;
    if (event.type !== 'experiment_exposure') {
      others.push(item);
      continue;
    }
    if (event.properties.experimentKey !== experiment.key) {
      accounting.otherExperiment++;
      continue;
    }
    let state = exposure.get(event.participantId);
    if (!state) {
      state = {
        variants: new Set(),
        unknown: false,
        first: null,
        firstVariant: null,
        exposures: 0,
      };
      exposure.set(event.participantId, state);
    }
    const variant = event.properties.variantKey;
    if (!variantKeys.has(variant)) {
      accounting.unknownVariant++;
      state.unknown = true;
      continue;
    }
    state.variants.add(variant);
    state.exposures++;
    if (
      state.first === null ||
      item.at < state.first.at ||
      (item.at === state.first.at && event.eventId < state.first.event.eventId)
    ) {
      state.first = item;
      state.firstVariant = variant;
    }
  }

  // 6–7: consistent participants and their entry point.
  const outcomes = new Map<
    string,
    ParticipantOutcome & { reservations: Set<string>; cancellations: Timed[] }
  >();
  let inconsistentParticipants = 0;
  let unknownVariantParticipants = 0;
  const excluded = new Set<string>();
  for (const [participantId, state] of exposure) {
    if (state.unknown) unknownVariantParticipants++;
    if (state.variants.size === 0) continue; // only unknown-variant exposures: never validly exposed
    if (state.variants.size > 1 || state.unknown) {
      inconsistentParticipants++;
      excluded.add(participantId);
      accounting.inconsistent += state.exposures;
      continue;
    }
    accounting.used++;
    accounting.repeatedExposures += state.exposures - 1;
    outcomes.set(participantId, {
      participantId,
      variantKey: state.firstVariant!,
      exposedAt: state.first!.at,
      searched: false,
      viewed: false,
      reserved: false,
      cancelled: false,
      reservations: new Set(),
      cancellations: [],
    });
  }

  // 8: behaviour after the first exposure.
  for (const item of others) {
    const { event } = item;
    if (excluded.has(event.participantId)) {
      accounting.inconsistent++;
      continue;
    }
    const outcome = outcomes.get(event.participantId);
    if (!outcome) {
      accounting.withoutExposure++;
      continue;
    }
    if (item.at < outcome.exposedAt) {
      accounting.beforeExposure++;
      continue;
    }
    switch (event.type) {
      case 'search_performed':
        outcome.searched = true;
        accounting.used++;
        break;
      case 'stay_viewed':
        outcome.viewed = true;
        accounting.used++;
        break;
      case 'reservation_created':
        outcome.reserved = true;
        outcome.reservations.add(event.properties.reservationId);
        accounting.used++;
        break;
      case 'reservation_cancelled':
        outcome.cancellations.push(item);
        break;
      case 'experiment_exposure':
        break; // handled above; unreachable
    }
  }

  // 9: cancellations of counted reservations only.
  const participants: ParticipantOutcome[] = [];
  for (const outcome of outcomes.values()) {
    for (const { event } of outcome.cancellations) {
      if (
        event.type === 'reservation_cancelled' &&
        outcome.reservations.has(event.properties.reservationId)
      ) {
        outcome.cancelled = true;
        accounting.used++;
      } else {
        accounting.unmatchedCancellations++;
      }
    }
    const { reservations: _r, cancellations: _c, ...rest } = outcome;
    participants.push(rest);
  }
  participants.sort((a, b) =>
    a.exposedAt === b.exposedAt
      ? a.participantId < b.participantId
        ? -1
        : 1
      : a.exposedAt - b.exposedAt,
  );

  return { participants, accounting, inconsistentParticipants, unknownVariantParticipants };
}

/** Sum of every bucket except `received`; equals `received` when nothing was lost. */
export function accountedFor(accounting: EventAccounting): number {
  const { received: _received, ...buckets } = accounting;
  return Object.values(buckets).reduce((sum, n) => sum + n, 0);
}
