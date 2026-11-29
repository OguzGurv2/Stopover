import { hashUtf8 } from './hash.js';

/**
 * A deterministic event id for the exposure of one participant to one variant in one run.
 *
 * Exposure means the variant was actually rendered, and only the first one counts. Giving every
 * exposure of the same (participant, experiment, variant) the same `eventId` lets the event
 * store's ordinary dedupe do the work: the first write is kept with its timestamp, every later
 * render (re-renders, reloads, retried deliveries) is a counted duplicate. The analysis still
 * takes the earliest exposure per participant itself, so it does not rely on this.
 *
 * The variant is part of the key on purpose: a participant later served a different variant
 * produces a different id, and the analysis flags them as inconsistent instead of the store
 * silently swallowing the evidence. The run (the experiment's `startedAt`) is part of it too: a
 * stopped experiment that is started again begins a new run, and its participants must be able
 * to enter it again.
 *
 * Format: 128 bits from four MurmurHash3 seeds, written as an RFC 9562 version 8 ("custom")
 * UUID, so it passes the same UUID validation as random v4 ids.
 */
export function exposureEventId(
  participantId: string,
  experimentKey: string,
  variantKey: string,
  runStartedAt: string | null,
): string {
  return hashedUuid(
    `exposure:${experimentKey}:${runStartedAt ?? 'unstarted'}:${variantKey}:${participantId}`,
  );
}

/** A version-8 UUID derived from `input`. Deterministic; not secret, not random. */
export function hashedUuid(input: string): string {
  const words = [1, 2, 3, 4].map((seed) => hashUtf8(input, seed));
  const hex = words.map((w) => w.toString(16).padStart(8, '0')).join('');
  const version = '8' + hex.slice(13, 16);
  const variant = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16) + hex.slice(17, 20);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${version}-${variant}-${hex.slice(20, 32)}`;
}
