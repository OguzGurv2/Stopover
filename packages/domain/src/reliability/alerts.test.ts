import { describe, expect, it } from 'vitest';
import {
  burnRateThreshold,
  evaluateBurnRateAlerts,
  mergeAlertIntervals,
  replayBurnRateAlerts,
  scaleRule,
  SRE_WORKBOOK_RULES,
  sumWindow,
  type AlertInterval,
  type CountsBucket,
} from './alerts.js';
import { DAY_MS, HOUR_MS, MINUTE_MS } from './slo.js';

const [FAST, SLOW, TICKET] = SRE_WORKBOOK_RULES as [
  (typeof SRE_WORKBOOK_RULES)[number],
  (typeof SRE_WORKBOOK_RULES)[number],
  (typeof SRE_WORKBOOK_RULES)[number],
];

/** `minutes` one-minute buckets of 1 000 requests ending at `end`, bad per minute from `bad`. */
function minutes(end: number, count: number, bad: (minute: number) => number): CountsBucket[] {
  return Array.from({ length: count }, (_, i) => {
    const start = end - (count - i) * MINUTE_MS;
    return { start, valid: 1000, good: 1000 - bad(i) };
  });
}

describe('burn-rate thresholds', () => {
  it('reproduces the SRE Workbook table for a 30-day window: 14.4×, 6× and 1×', () => {
    const thresholds = SRE_WORKBOOK_RULES.map((r) => burnRateThreshold(r, 30 * DAY_MS));
    expect(thresholds[0]).toBeCloseTo(14.4, 10);
    expect(thresholds[1]).toBeCloseTo(6, 10);
    expect(thresholds[2]).toBeCloseTo(1, 10);
  });

  it('scales with the SLO window: 13.44×, 5.6× and 0.93× for 28 days', () => {
    const thresholds = SRE_WORKBOOK_RULES.map((r) => burnRateThreshold(r, 28 * DAY_MS));
    expect(thresholds[0]).toBeCloseTo(13.44, 10);
    expect(thresholds[1]).toBeCloseTo(5.6, 10);
    expect(thresholds[2]).toBeCloseTo(0.9333333333, 9);
  });

  it('means "2 % of the budget in one hour" for the fast-burn page', () => {
    // At exactly the threshold for one hour, the share of a 30-day budget spent is 2 %.
    const threshold = burnRateThreshold(FAST, 30 * DAY_MS);
    expect((threshold * HOUR_MS) / (30 * DAY_MS)).toBeCloseTo(0.02, 12);
  });

  it('compresses windows, not thresholds', () => {
    const compressed = scaleRule(FAST, 60);
    expect(compressed.longWindowMs).toBe(MINUTE_MS);
    expect(compressed.shortWindowMs).toBe(5_000);
    expect(compressed.budgetFraction).toBe(FAST.budgetFraction);
    expect(() => scaleRule(FAST, 0)).toThrow(RangeError);
  });
});

describe('sumWindow', () => {
  it('sums buckets whose start lies in [from, to)', () => {
    const series = [0, 10, 20, 30].map((start) => ({ start, good: 1, valid: 2 }));
    expect(sumWindow(series, 10, 30)).toEqual({ good: 2, valid: 4 });
    expect(sumWindow(series, 11, 30)).toEqual({ good: 1, valid: 2 });
    expect(sumWindow(series, 40, 50)).toEqual({ good: 0, valid: 0 });
  });

  it('with a bucket width, also counts the bucket the window starts in', () => {
    const series = [0, 10, 20, 30].map((start) => ({ start, good: 1, valid: 2 }));
    // A 10-wide window ending at 32 starts at 22, inside the bucket that began at 20.
    expect(sumWindow(series, 22, 32)).toEqual({ good: 1, valid: 2 });
    expect(sumWindow(series, 22, 32, 10)).toEqual({ good: 2, valid: 4 });
    // On a boundary both conventions agree.
    expect(sumWindow(series, 20, 40, 10)).toEqual(sumWindow(series, 20, 40));
  });
});

describe('multi-window evaluation', () => {
  const now = Date.UTC(2026, 10, 29, 12);
  const options = { now, target: 0.995, sloWindowMs: 30 * DAY_MS };

  it('stays quiet at a healthy error rate', () => {
    // 0.1 % bad against a 0.5 % allowance: burn rate 0.2.
    const series = minutes(now, 6 * 60, () => 1);
    const results = evaluateBurnRateAlerts(series, options);
    expect(results.map((r) => r.firing)).toEqual([false, false, false]);
    expect(results[0]!.long.burnRate).toBeCloseTo(0.2, 10);
  });

  it('pages for a fast burn when both the hour and the last 5 minutes are hot', () => {
    // Healthy for 50 minutes, then 10 minutes of total failure.
    const series = minutes(now, 60, (m) => (m >= 50 ? 1000 : 0));
    const [fast] = evaluateBurnRateAlerts(series, options);
    expect(fast!.long.burnRate).toBeCloseTo(10 / 60 / 0.005, 6); // 33.3×
    expect(fast!.short.burnRate).toBeCloseTo(200, 6);
    expect(fast!.firing).toBe(true);
  });

  it('resets once the short window is clean, even though the hour is still hot', () => {
    // The outage ended 6 minutes ago: the long window still shows it, the short one does not.
    const series = minutes(now, 60, (m) => (m >= 44 && m < 54 ? 1000 : 0));
    const [fast] = evaluateBurnRateAlerts(series, options);
    expect(fast!.long.burnRate).toBeGreaterThan(14.4);
    expect(fast!.short.burnRate).toBe(0);
    expect(fast!.firing).toBe(false);
  });

  it('does not page for a brief blip that the long window shows is small', () => {
    // Two minutes of 30 % errors: the short window burns 120×, the hour only 2×.
    const series = minutes(now, 60, (m) => (m >= 58 ? 300 : 0));
    const [fast] = evaluateBurnRateAlerts(series, options);
    expect(fast!.short.burnRate).toBeGreaterThan(14.4);
    expect(fast!.long.burnRate).toBeLessThan(14.4);
    expect(fast!.firing).toBe(false);
  });

  it('gives identical results in compressed time (an hour as a minute)', () => {
    const real = minutes(now, 60, (m) => (m >= 50 ? 1000 : 0));
    const compressed = real.map((b) => ({ ...b, start: now - (now - b.start) / 60 }));
    const a = evaluateBurnRateAlerts(real, options);
    const b = evaluateBurnRateAlerts(compressed, { ...options, timeScale: 60 });
    expect(b.map((r) => r.firing)).toEqual(a.map((r) => r.firing));
    expect(b[0]!.long.burnRate).toBeCloseTo(a[0]!.long.burnRate!, 10);
    expect(b[0]!.long.windowMs).toBe(MINUTE_MS);
  });

  it('can require a minimum number of events before anything fires', () => {
    const series = [{ start: now - 1_000, good: 2, valid: 3 }];
    const loud = evaluateBurnRateAlerts(series, options);
    expect(loud[0]!.long.burnRate).toBeCloseTo(66.67, 1);
    expect(loud[0]!.firing).toBe(true);
    const guarded = evaluateBurnRateAlerts(series, { ...options, minValidEvents: 10 });
    expect(guarded[0]!.firing).toBe(false);
    expect(guarded[0]!.insufficientData).toBe(true);
  });

  it('reports no burn rate, and does not fire, without traffic', () => {
    const [fast] = evaluateBurnRateAlerts([], options);
    expect(fast!.long.burnRate).toBeNull();
    expect(fast!.firing).toBe(false);
  });

  it('pages for a slow burn that never reaches the fast threshold', () => {
    // 4 % bad for six hours: 8×, above 6× (slow) and below 14.4× (fast).
    const series = minutes(now, 6 * 60, () => 40);
    const [fast, slow, ticket] = evaluateBurnRateAlerts(series, options);
    expect(fast!.firing).toBe(false);
    expect(slow!.firing).toBe(true);
    expect(slow!.rule.id).toBe(SLOW.id);
    // Only six hours of data: the 3-day window sees the same 8× and files a ticket too.
    expect(ticket!.rule.id).toBe(TICKET.id);
    expect(ticket!.firing).toBe(true);
  });
});

describe('replaying alerts over a history', () => {
  it('fires during an outage and resolves a short window after it ends', () => {
    const start = Date.UTC(2026, 10, 1);
    // Five-minute buckets for two days; a 20-minute outage at hour 30.
    const outageFrom = start + 30 * HOUR_MS;
    const series: CountsBucket[] = [];
    for (let t = start; t < start + 2 * DAY_MS; t += 5 * MINUTE_MS) {
      const down = t >= outageFrom && t < outageFrom + 20 * MINUTE_MS;
      series.push({ start: t, valid: 500, good: down ? 0 : 500 });
    }
    const intervals = replayBurnRateAlerts(series, {
      bucketMs: 5 * MINUTE_MS,
      target: 0.999,
      sloWindowMs: 28 * DAY_MS,
    });
    const fast = intervals.find((i) => i.ruleId === 'fast-burn')!;
    // Evaluated at the end of the first bad bucket: paged within five minutes.
    expect(fast.firedAt).toBe(outageFrom + 5 * MINUTE_MS);
    // Resolved at the first evaluation whose 5-minute window holds no outage.
    expect(fast.resolvedAt).toBe(outageFrom + 25 * MINUTE_MS);
    expect(fast.peakBurnRate).toBeCloseTo(20 / 60 / 0.001, 6);
    expect(intervals.every((i) => i.firedAt >= outageFrom)).toBe(true);
  });

  it('leaves an alert open when it is still firing at the end', () => {
    const series = [0, 1, 2].map((i) => ({ start: i * MINUTE_MS, valid: 10, good: 0 }));
    const intervals = replayBurnRateAlerts(series, {
      bucketMs: MINUTE_MS,
      target: 0.99,
      sloWindowMs: 28 * DAY_MS,
      rules: [FAST],
    });
    expect(intervals).toHaveLength(1);
    expect(intervals[0]!.resolvedAt).toBeNull();
  });
});

describe('merging flapping alerts', () => {
  const interval = (firedAt: number, resolvedAt: number, peak = 10): AlertInterval => ({
    ruleId: 'slow-burn',
    severity: 'page',
    firedAt,
    resolvedAt,
    peakBurnRate: peak,
  });

  it('joins re-fires within the gap and counts them', () => {
    const merged = mergeAlertIntervals(
      [interval(0, 10), interval(15, 30, 20), interval(100, 120)],
      10,
    );
    expect(merged).toEqual([
      { ...interval(0, 30, 20), flaps: 1 },
      { ...interval(100, 120), flaps: 0 },
    ]);
  });

  it('keeps different rules apart', () => {
    const other = { ...interval(12, 20), ruleId: 'fast-burn' };
    expect(mergeAlertIntervals([interval(0, 10), other], 10)).toHaveLength(2);
  });
});
