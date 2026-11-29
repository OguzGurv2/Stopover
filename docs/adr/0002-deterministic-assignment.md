# ADR 0002: Deterministic experiment assignment

- Status: accepted
- Date: 2026-11-29

## Context

The search-card experiment must show each anonymous participant the same variant on every visit,
in the static demo (browser, no server) and later in the local API (Node). There is no account
and no assignment table in the demo, and storing assignments in the browser would make the
analysis depend on storage that can be cleared or blocked. Traffic allocation must be adjustable
without reshuffling participants who are already in the experiment, and assignment must not
depend on anything that differs between JavaScript engines.

## Decision

Assignment is a pure function of `(salt, experiment key, participant id)`, in
`@stopover/experimentation`:

1. The string `${salt}:${experimentKey}:${participantId}` is encoded to UTF-8 by hand (no
   `TextEncoder`; a lone surrogate becomes U+FFFD exactly as `TextEncoder` does) and hashed
   with MurmurHash3 x86-32 using `Math.imul` and shifts. Test vectors come from the reference C
   implementation (Python `mmh3`).
2. Two buckets in [0, 10 000) come from the same bytes with two seeds: the **allocation
   bucket** (seed 0) and the **variant bucket** (seed `0x9e3779b9`). Bucket = hash mod 10 000;
   the modulo bias is 2.3 × 10⁻⁶ relative between buckets.
3. A participant is enrolled when `allocationBucket < trafficAllocationBps` (0 bps enrols
   nobody, 10 000 everyone, 1 bps exactly bucket 0). Variants are laid out in definition order
   on [0, 10 000) with widths equal to their weights; variant _i_ owns `[c(i−1), c(i))`.
4. Only a `running` experiment enrols anyone. Draft, stopped, outside the allocation, a missing
   experiment or an unmapped variant all serve the flag's default (the control) and log no
   exposure.
5. Flags live in one static config (owner decision). A flag maps each variant to a UI value and
   names a default; `validateFlags` checks the config in a test.
6. An exposure is logged when the variant is on screen (search results with at least one card),
   with a deterministic event id derived from participant, experiment, variant and the run's
   start time. The event store's existing `eventId` dedupe keeps the first one; every later
   render is a counted duplicate.

## What the scheme guarantees

- Same inputs, same variant, on every engine and in every session; nothing is stored.
- Raising the allocation only adds participants (bucket in [old, new)); lowering it only
  removes them. Nobody who stays enrolled changes variant, because the variant bucket does not
  depend on the allocation. Tests check both, and that the two buckets are independent.
- Changing weights moves only participants whose variant bucket lies between the old and the new
  boundary: |Δweight| of traffic for two variants, the minimum. With three or more variants a
  change can move more than the minimum (boundaries are contiguous).
- Changing the salt or the key reshuffles everyone; neither may change while running.

## Consequences

- The browser and Node agree by construction; the Playwright suite also checks it, by choosing
  participant ids in Node and asserting the variant the browser renders.
- The demo page is pre-rendered with the control cards, and assignment needs the experiment's
  status (an IndexedDB read), so a B participant sees A briefly before B appears. The exposure
  is logged only once B is rendered. A server or edge assignment would remove the flash; a
  static host cannot.
- Restarting a stopped experiment starts a new run: exposure ids include the run's start, so
  participants can enter again, and the analysis ignores events from before the start.
- Hashing is not secret: anyone who knows the salt and their id can compute their variant. That
  is acceptable for UI experiments and would not be for anything security-relevant.
