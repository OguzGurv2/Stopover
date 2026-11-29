/**
 * SLIs, SLOs and error budgets as plain arithmetic on event counts.
 *
 * An SLI here is always a ratio of good events to valid events:
 * - availability: good requests / valid requests;
 * - latency: good requests that finished within the threshold / good requests. Failures are
 *   left out of the latency SLI because the availability SLI already counts them: a fast
 *   error must not look like a fast request, and a slow error must not be counted twice.
 */

export interface EventCounts {
  good: number;
  valid: number;
}

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
export const MINUTE_MS = 60_000;

function assertCounts({ good, valid }: EventCounts): void {
  if (!Number.isInteger(good) || !Number.isInteger(valid) || good < 0 || valid < good) {
    throw new RangeError(`Invalid event counts: ${good} good of ${valid} valid`);
  }
}

/** An objective is a share strictly between 0 and 1. 100 % leaves no budget at all. */
export function assertTarget(target: number): void {
  if (!Number.isFinite(target) || target <= 0 || target >= 1) {
    throw new RangeError(`An SLO target must be between 0 and 1 (exclusive), got ${target}`);
  }
}

/** good / valid, or null when there were no valid events (no data is not 100 %). */
export function sliRatio(counts: EventCounts): number | null {
  assertCounts(counts);
  return counts.valid === 0 ? null : counts.good / counts.valid;
}

/** The availability SLI's counts. */
export function availabilityCounts(metrics: { good: number; valid: number }): EventCounts {
  return { good: metrics.good, valid: metrics.valid };
}

/** The latency SLI's counts: fast good requests out of good requests. */
export function latencyCounts(metrics: { fastGood: number; good: number }): EventCounts {
  return { good: metrics.fastGood, valid: metrics.good };
}

export function addCounts(a: EventCounts, b: EventCounts): EventCounts {
  return { good: a.good + b.good, valid: a.valid + b.valid };
}

export interface ErrorBudget {
  target: number;
  windowMs: number;
  valid: number;
  bad: number;
  /** Bad events the objective allows for these valid events: (1 − target) × valid. */
  allowedBad: number;
  /** allowedBad − bad. Negative once the budget is overspent. */
  remainingBad: number;
  /** bad / allowedBad: 0 untouched, 1 exhausted, above 1 overspent. Null without valid events. */
  consumed: number | null;
  /** 1 − consumed. Negative once overspent. */
  remaining: number | null;
  /**
   * The same budget as time: how long a total outage the objective tolerates in the window,
   * assuming steady traffic. 99.5 % over 28 days is 3 h 21 min 36 s.
   */
  allowedDowntimeMs: number;
  /** consumed × allowedDowntimeMs: the full-outage time the bad events are equivalent to. */
  consumedDowntimeMs: number | null;
  exhausted: boolean;
}

/**
 * The error budget of an event-based SLO: 1 − target of the valid events may be bad. Uses the
 * events observed so far as the denominator, which is all a running system knows; a window
 * whose traffic is not over yet will see its allowance grow as more requests arrive.
 */
export function errorBudget(
  counts: EventCounts,
  { target, windowMs }: { target: number; windowMs: number },
): ErrorBudget {
  assertCounts(counts);
  assertTarget(target);
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError(`The SLO window must be positive, got ${windowMs}`);
  }
  const bad = counts.valid - counts.good;
  const allowedBad = (1 - target) * counts.valid;
  const consumed = counts.valid === 0 ? null : bad / allowedBad;
  const allowedDowntimeMs = (1 - target) * windowMs;
  return {
    target,
    windowMs,
    valid: counts.valid,
    bad,
    allowedBad,
    remainingBad: allowedBad - bad,
    consumed,
    remaining: consumed === null ? null : 1 - consumed,
    allowedDowntimeMs,
    consumedDowntimeMs: consumed === null ? null : consumed * allowedDowntimeMs,
    // Count-based, with the same tolerance as `evaluateSlo`: 5 bad of an allowed 5 is exhausted.
    exhausted: consumed !== null && bad >= allowedBad - 1e-9,
  };
}

export interface SloEvaluation {
  sli: number | null;
  target: number;
  /** SLI at or above target; null without valid events. */
  met: boolean | null;
  budget: ErrorBudget;
}

export function evaluateSlo(
  counts: EventCounts,
  objective: { target: number; windowMs: number },
): SloEvaluation {
  const budget = errorBudget(counts, objective);
  const sli = sliRatio(counts);
  // Compare counts, not floating-point ratios: met ⇔ bad ≤ allowed (with a hair of tolerance so
  // exactly 995 of 1000 meets 99.5 %).
  const met = sli === null ? null : budget.bad <= budget.allowedBad + 1e-9;
  return { sli, target: objective.target, met, budget };
}

/**
 * How fast the budget is being spent: the observed bad-event rate divided by the rate the
 * objective allows. 1 spends exactly the whole budget over the window; 14.4 spends a 30-day
 * budget in 50 hours. Null without valid events.
 */
export function burnRate(counts: EventCounts, target: number): number | null {
  assertCounts(counts);
  assertTarget(target);
  if (counts.valid === 0) return null;
  return (counts.valid - counts.good) / counts.valid / (1 - target);
}
