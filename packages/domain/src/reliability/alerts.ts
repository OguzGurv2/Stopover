import { burnRate, DAY_MS, HOUR_MS, MINUTE_MS, type EventCounts } from './slo.js';

/**
 * Multi-window, multi-burn-rate alerting (Google SRE Workbook, "Alerting on SLOs", the
 * recommended setup). A rule fires when the burn rate over a long window AND over a short
 * window are both at or above its threshold: the long window proves the spend is significant,
 * the short one that it is still happening, so the alert resets minutes after a fix instead of
 * hours.
 *
 * Rules are written as "this share of the window's budget, spent within the long window"; the
 * threshold follows from the SLO window: threshold = budgetFraction × sloWindow / longWindow.
 * For the workbook's 30-day window that gives its 14.4×, 6× and 1×; for a 28-day window,
 * 13.44×, 5.6× and 0.93×.
 */
export interface BurnRateRule {
  id: string;
  label: string;
  severity: 'page' | 'ticket';
  /** Share of the whole window's budget that, spent within `longWindowMs`, should alert. */
  budgetFraction: number;
  longWindowMs: number;
  shortWindowMs: number;
}

export const SRE_WORKBOOK_RULES: readonly BurnRateRule[] = [
  {
    id: 'fast-burn',
    label: 'Fast burn',
    severity: 'page',
    budgetFraction: 0.02,
    longWindowMs: HOUR_MS,
    shortWindowMs: 5 * MINUTE_MS,
  },
  {
    id: 'slow-burn',
    label: 'Slow burn',
    severity: 'page',
    budgetFraction: 0.05,
    longWindowMs: 6 * HOUR_MS,
    shortWindowMs: 30 * MINUTE_MS,
  },
  {
    id: 'ticket',
    label: 'Steady burn',
    severity: 'ticket',
    budgetFraction: 0.1,
    longWindowMs: 3 * DAY_MS,
    shortWindowMs: 6 * HOUR_MS,
  },
];

/** The burn rate at which a rule fires for an SLO window. */
export function burnRateThreshold(
  rule: Pick<BurnRateRule, 'budgetFraction' | 'longWindowMs'>,
  sloWindowMs: number,
): number {
  if (!(sloWindowMs > 0) || !(rule.longWindowMs > 0) || !(rule.budgetFraction > 0)) {
    throw new RangeError('Burn-rate thresholds need a positive window and budget share');
  }
  return (rule.budgetFraction * sloWindowMs) / rule.longWindowMs;
}

/**
 * The same rule in compressed time: windows divided by `timeScale`. A demo that compresses an
 * hour into a minute (60) evaluates "the last hour" over the last 60 seconds. Thresholds do
 * not change, because both the SLO window and the rule windows shrink by the same factor.
 */
export function scaleRule(rule: BurnRateRule, timeScale: number): BurnRateRule {
  if (!(timeScale > 0)) throw new RangeError('The time scale must be positive');
  return {
    ...rule,
    longWindowMs: rule.longWindowMs / timeScale,
    shortWindowMs: rule.shortWindowMs / timeScale,
  };
}

/** One time bucket of SLI counts. `start` is in epoch milliseconds. */
export interface CountsBucket extends EventCounts {
  start: number;
}

/**
 * Sum of the buckets in `[from, to)`. `series` must be sorted by start. With `bucketMs`, a
 * bucket counts if it overlaps the window at all (it started up to one bucket before `from`):
 * when "now" falls just after a bucket boundary, a window as short as one bucket still holds a
 * full bucket of data instead of almost none. Without it, a bucket counts if it starts in the
 * window, which is exact when `from` is a bucket boundary.
 */
export function sumWindow(
  series: readonly CountsBucket[],
  from: number,
  to: number,
  bucketMs = 0,
): EventCounts {
  let good = 0;
  let valid = 0;
  const first = bucketMs > 0 ? from - bucketMs + 1 : from;
  for (let i = lowerBound(series, first); i < series.length && series[i]!.start < to; i++) {
    good += series[i]!.good;
    valid += series[i]!.valid;
  }
  return { good, valid };
}

function lowerBound(series: readonly CountsBucket[], start: number): number {
  let lo = 0;
  let hi = series.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (series[mid]!.start < start) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface WindowBurn {
  windowMs: number;
  counts: EventCounts;
  burnRate: number | null;
}

export interface AlertEvaluation {
  rule: BurnRateRule;
  /** The rule's threshold for this SLO window. */
  threshold: number;
  long: WindowBurn;
  short: WindowBurn;
  firing: boolean;
  /** True when a window held fewer valid events than `minValidEvents`, so nothing could fire. */
  insufficientData: boolean;
}

export interface AlertOptions {
  /** Evaluation time, epoch ms. Windows end here. */
  now: number;
  target: number;
  /** The SLO window in real (uncompressed) time. */
  sloWindowMs: number;
  rules?: readonly BurnRateRule[];
  /** Divide every alert window by this (compressed demo time). Default 1. */
  timeScale?: number;
  /** Bucket width of `series`; windows then include the bucket they start in (`sumWindow`). */
  bucketMs?: number;
  /**
   * Fewer valid events than this in either window and the rule cannot fire. With very little
   * traffic one failure is a huge burn rate (1 bad of 3 is 67× a 99.5 % objective); real
   * systems handle this with a minimum or with synthetic traffic. Default 1.
   */
  minValidEvents?: number;
}

/** Evaluates every rule at one instant. */
export function evaluateBurnRateAlerts(
  series: readonly CountsBucket[],
  {
    now,
    target,
    sloWindowMs,
    rules = SRE_WORKBOOK_RULES,
    timeScale = 1,
    minValidEvents = 1,
    bucketMs = 0,
  }: AlertOptions,
): AlertEvaluation[] {
  return rules.map((original) => {
    const rule = scaleRule(original, timeScale);
    const window = (windowMs: number): WindowBurn => {
      const counts = sumWindow(series, now - windowMs, now, bucketMs);
      return { windowMs, counts, burnRate: burnRate(counts, target) };
    };
    const long = window(rule.longWindowMs);
    const short = window(rule.shortWindowMs);
    const threshold = burnRateThreshold(original, sloWindowMs);
    const insufficientData =
      long.counts.valid < minValidEvents || short.counts.valid < minValidEvents;
    const firing =
      !insufficientData &&
      long.burnRate !== null &&
      short.burnRate !== null &&
      long.burnRate >= threshold &&
      short.burnRate >= threshold;
    return { rule, threshold, long, short, firing, insufficientData };
  });
}

export interface AlertInterval {
  ruleId: string;
  severity: BurnRateRule['severity'];
  /** First evaluation (bucket end, epoch ms) at which the rule fired. */
  firedAt: number;
  /** First evaluation at which it no longer fired; null if still firing at the end. */
  resolvedAt: number | null;
  /** Highest long-window burn rate while firing. */
  peakBurnRate: number;
}

/**
 * Replays the rules over a history, evaluating at the end of every bucket (as a monitoring
 * system evaluating every `bucketMs` would), and returns when each rule fired and resolved.
 * Uses prefix sums, so a 28-day history at 5-minute resolution is a few thousand steps.
 */
export function replayBurnRateAlerts(
  series: readonly CountsBucket[],
  options: Omit<AlertOptions, 'now'> & { bucketMs: number },
): AlertInterval[] {
  const {
    target,
    sloWindowMs,
    rules = SRE_WORKBOOK_RULES,
    timeScale = 1,
    minValidEvents = 1,
    bucketMs,
  } = options;
  const n = series.length;
  const goodPrefix = new Float64Array(n + 1);
  const validPrefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    goodPrefix[i + 1] = goodPrefix[i]! + series[i]!.good;
    validPrefix[i + 1] = validPrefix[i]! + series[i]!.valid;
  }
  const intervals: AlertInterval[] = [];
  for (const original of rules) {
    const rule = scaleRule(original, timeScale);
    const threshold = burnRateThreshold(original, sloWindowMs);
    let open: AlertInterval | null = null;
    for (let i = 0; i < n; i++) {
      const now = series[i]!.start + bucketMs;
      const burn = (windowMs: number) => {
        const from = lowerBound(series, now - windowMs);
        const valid = validPrefix[i + 1]! - validPrefix[from]!;
        const good = goodPrefix[i + 1]! - goodPrefix[from]!;
        return { valid, rate: valid === 0 ? null : (valid - good) / valid / (1 - target) };
      };
      const long = burn(rule.longWindowMs);
      const short = burn(rule.shortWindowMs);
      const firing =
        long.valid >= minValidEvents &&
        short.valid >= minValidEvents &&
        long.rate !== null &&
        short.rate !== null &&
        long.rate >= threshold &&
        short.rate >= threshold;
      if (firing) {
        if (!open) {
          open = {
            ruleId: original.id,
            severity: original.severity,
            firedAt: now,
            resolvedAt: null,
            peakBurnRate: long.rate!,
          };
          intervals.push(open);
        } else {
          open.peakBurnRate = Math.max(open.peakBurnRate, long.rate!);
        }
      } else if (open) {
        open.resolvedAt = now;
        open = null;
      }
    }
  }
  return intervals.sort((a, b) => a.firedAt - b.firedAt || a.ruleId.localeCompare(b.ruleId));
}

/**
 * Joins intervals of the same rule that are separated by at most `gapMs`. With little traffic
 * a short window holds few events, so an alert can resolve and fire again within minutes
 * ("flapping"); alert managers hide this with a resolve delay. `flaps` counts the joins.
 */
export function mergeAlertIntervals(
  intervals: readonly AlertInterval[],
  gapMs: number,
): (AlertInterval & { flaps: number })[] {
  const merged: (AlertInterval & { flaps: number })[] = [];
  const open = new Map<string, AlertInterval & { flaps: number }>();
  for (const interval of [...intervals].sort((a, b) => a.firedAt - b.firedAt)) {
    const previous = open.get(interval.ruleId);
    if (
      previous &&
      previous.resolvedAt !== null &&
      interval.firedAt - previous.resolvedAt <= gapMs
    ) {
      previous.resolvedAt = interval.resolvedAt;
      previous.peakBurnRate = Math.max(previous.peakBurnRate, interval.peakBurnRate);
      previous.flaps++;
      continue;
    }
    const copy = { ...interval, flaps: 0 };
    open.set(interval.ruleId, copy);
    merged.push(copy);
  }
  return merged;
}
