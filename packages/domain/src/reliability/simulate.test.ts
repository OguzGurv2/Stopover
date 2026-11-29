import { reliabilitySnapshotSchema } from '@stopover/contracts';
import { describe, expect, it } from 'vitest';
import { replayBurnRateAlerts } from './alerts.js';
import { simulateReliabilityHistory } from './simulate.js';
import { availabilityCounts, DAY_MS, evaluateSlo, latencyCounts } from './slo.js';

const NOW = Date.UTC(2026, 10, 29, 15, 30);
const history = simulateReliabilityHistory({ now: NOW });
const W = 28 * DAY_MS;
const service = (name: string) => history.snapshot.services.find((s) => s.service === name)!;

describe('simulated reliability history', () => {
  it('is labelled simulated, uses model quantiles, and satisfies the snapshot contract', () => {
    expect(history.snapshot.source).toBe('simulated');
    expect(history.snapshot.percentileMethod).toBe('model-quantile');
    expect(() => reliabilitySnapshotSchema.parse(history.snapshot)).not.toThrow();
  });

  it('covers the 28 days up to the last UTC midnight in 5-minute buckets', () => {
    expect(history.snapshot.to).toBe(Date.UTC(2026, 10, 29));
    expect(history.snapshot.to - history.snapshot.from).toBe(W);
    expect(service('search').buckets).toHaveLength(28 * 288);
  });

  it('is deterministic for a seed and changes with it', () => {
    expect(simulateReliabilityHistory({ now: NOW })).toEqual(history);
    const other = simulateReliabilityHistory({ now: NOW, seed: 7 });
    expect(other.snapshot.services[0]!.totals.requests).not.toBe(service('search').totals.requests);
  });

  it('keeps totals equal to the sum of the buckets', () => {
    for (const s of history.snapshot.services) {
      const sum = s.buckets.reduce(
        (acc, b) => ({ valid: acc.valid + b.valid, bad: acc.bad + b.bad }),
        { valid: 0, bad: 0 },
      );
      expect(s.totals.valid).toBe(sum.valid);
      expect(s.totals.bad).toBe(sum.bad);
      expect(s.totals.good + s.totals.bad).toBe(s.totals.valid);
      expect(s.totals.valid + s.totals.aborted).toBe(s.totals.requests);
    }
  });

  it('tells the intended story: search comfortable, reservations nearly out of budget', () => {
    const search = service('search').totals;
    const reservations = service('reservations').totals;
    const consumed = (counts: { good: number; valid: number }, target: number) =>
      evaluateSlo(counts, { target, windowMs: W }).budget.consumed!;
    expect(consumed(availabilityCounts(search), 0.995)).toBeGreaterThan(0.15);
    expect(consumed(availabilityCounts(search), 0.995)).toBeLessThan(0.4);
    expect(consumed(latencyCounts(search), 0.95)).toBeLessThan(0.5);
    expect(consumed(availabilityCounts(reservations), 0.999)).toBeGreaterThan(0.75);
    expect(consumed(availabilityCounts(reservations), 0.999)).toBeLessThan(1);
  });

  it('pages within ten minutes of the reservations outage', () => {
    const outage = history.incidents.find((i) => i.id === 'reservations-outage')!;
    const series = service('reservations').buckets.map((b) => ({
      start: b.start,
      ...availabilityCounts(b),
    }));
    const alerts = replayBurnRateAlerts(series, {
      bucketMs: history.snapshot.bucketMs,
      target: 0.999,
      sloWindowMs: W,
    });
    const page = alerts.find(
      (a) =>
        a.ruleId === 'fast-burn' &&
        a.firedAt >= outage.start &&
        a.firedAt <= outage.end + 5 * 60_000,
    );
    expect(page).toBeDefined();
    expect(page!.firedAt - outage.start).toBeLessThanOrEqual(10 * 60_000);
  });

  it('pages slowly, not fast, for the search latency regression', () => {
    const regression = history.incidents.find((i) => i.id === 'search-latency-regression')!;
    const series = service('search').buckets.map((b) => ({ start: b.start, ...latencyCounts(b) }));
    const alerts = replayBurnRateAlerts(series, {
      bucketMs: history.snapshot.bucketMs,
      target: 0.95,
      sloWindowMs: W,
    });
    const during = alerts.filter(
      (a) => a.firedAt >= regression.start && a.firedAt <= regression.end,
    );
    expect(during.some((a) => a.ruleId === 'slow-burn')).toBe(true);
    expect(during.some((a) => a.ruleId === 'fast-burn')).toBe(false);
  });

  it('describes every incident inside the window', () => {
    expect(history.incidents).toHaveLength(4);
    for (const incident of history.incidents) {
      expect(incident.start).toBeGreaterThanOrEqual(history.snapshot.from);
      expect(incident.end).toBeLessThanOrEqual(history.snapshot.to);
      expect(incident.label.length).toBeGreaterThan(10);
    }
  });
});
