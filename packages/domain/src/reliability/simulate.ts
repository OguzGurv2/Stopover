import type {
  ErrorCode,
  ErrorCounts,
  MetricsBucket,
  ReliabilityService,
  ReliabilitySnapshot,
  ServiceMetrics,
} from '@stopover/contracts';
import { LATENCY_THRESHOLD_MS } from '@stopover/contracts';
import { createRng, type Rng } from '../random.js';
import { DAY_MS, HOUR_MS, MINUTE_MS } from './slo.js';

/**
 * A SIMULATED reliability history: 28 days of traffic for search and reservations at 5-minute
 * resolution, with a few scripted incidents, so budget burn-down and burn-rate alerts can be
 * shown over a realistic window. Nothing here is measured. Deterministic for a seed and end
 * date.
 *
 * Model, per service and bucket: requests are Poisson around a daily cycle (busiest at 19:00
 * UTC, quietest at 07:00, 15 % busier at weekends); each request fails independently with a
 * small baseline probability, raised during incidents; latency is log-normal, so the share
 * within the threshold is Φ((ln T − ln median) / σ) and the percentiles are its quantiles.
 */
export interface SimulatedIncident {
  id: string;
  service: ReliabilityService;
  sli: 'availability' | 'latency';
  /** What happened, in plain words. */
  label: string;
  start: number;
  end: number;
}

export interface SimulatedHistory {
  seed: number;
  snapshot: ReliabilitySnapshot;
  incidents: SimulatedIncident[];
}

interface ServiceModel {
  service: ReliabilityService;
  /** Mean requests per 5 minutes at an average hour. */
  meanPerBucket: number;
  errorRate: number;
  medianMs: number;
  sigma: number;
  cacheHitRate: number;
}

const MODELS: readonly ServiceModel[] = [
  {
    service: 'search',
    meanPerBucket: 1_500,
    errorRate: 0.0007,
    medianMs: 140,
    sigma: 0.45,
    cacheHitRate: 0.72,
  },
  {
    service: 'reservations',
    meanPerBucket: 100,
    errorRate: 0.0002,
    medianMs: 380,
    sigma: 0.35,
    cacheHitRate: 0,
  },
];

interface IncidentEffect extends SimulatedIncident {
  errorRate?: number;
  errorCode?: ErrorCode;
  latencyFactor?: number;
  cacheHitRate?: number;
}

/** Day offsets and times (UTC) of the scripted incidents. */
function scriptIncidents(start: number): IncidentEffect[] {
  const at = (day: number, hour: number, minute = 0) =>
    start + day * DAY_MS + hour * HOUR_MS + minute * MINUTE_MS;
  return [
    {
      id: 'search-cache-failover',
      service: 'search',
      sli: 'availability',
      label: 'Cache failover: half of all searches failed for 40 minutes',
      start: at(5, 14, 10),
      end: at(5, 14, 50),
      errorRate: 0.5,
      errorCode: 'UNAVAILABLE',
      latencyFactor: 1.8,
      cacheHitRate: 0.05,
    },
    {
      id: 'reservations-slow-writes',
      service: 'reservations',
      sli: 'availability',
      label: 'Slow writes after a deploy: 0.8% of reservations timed out for 30 hours',
      start: at(12, 6),
      end: at(13, 12),
      errorRate: 0.008,
      errorCode: 'TIMEOUT',
      latencyFactor: 1.4,
    },
    {
      id: 'search-latency-regression',
      service: 'search',
      sli: 'latency',
      label: 'Latency regression: a query change made searches 2.5 times slower for 9 hours',
      start: at(19, 9),
      end: at(19, 18),
      latencyFactor: 2.5,
    },
    {
      id: 'reservations-outage',
      service: 'reservations',
      sli: 'availability',
      label: 'Outage: every reservation failed for 8 minutes',
      start: at(24, 19, 20),
      end: at(24, 19, 28),
      errorRate: 1,
      errorCode: 'UNAVAILABLE',
    },
  ];
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7: ample for simulation). */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

/** z-scores of the reported quantiles. */
const Z = { p50: 0, p95: 1.6448536269514722, p99: 2.3263478740408408, max: 3.090232306167813 };

function poisson(rng: Rng, mean: number): number {
  if (mean <= 0) return 0;
  if (mean < 30) {
    // Knuth: multiply uniforms until the product falls below e^−mean.
    const limit = Math.exp(-mean);
    let k = 0;
    let product = rng.next();
    while (product > limit) {
      k++;
      product *= rng.next();
    }
    return k;
  }
  return Math.max(0, Math.round(rng.normal(mean, Math.sqrt(mean))));
}

function binomial(rng: Rng, n: number, p: number): number {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (n <= 64) {
    let k = 0;
    for (let i = 0; i < n; i++) if (rng.next() < p) k++;
    return k;
  }
  if (n * p < 15) return Math.min(n, poisson(rng, n * p));
  if (n * (1 - p) < 15) return n - Math.min(n, poisson(rng, n * (1 - p)));
  const k = Math.round(rng.normal(n * p, Math.sqrt(n * p * (1 - p))));
  return Math.min(n, Math.max(0, k));
}

/** Busiest at 19:00 UTC, quietest at 07:00; 15 % more traffic on Saturdays and Sundays. */
function trafficFactor(t: number): number {
  const hour = (t % DAY_MS) / HOUR_MS;
  const weekday = new Date(t).getUTCDay();
  const weekend = weekday === 0 || weekday === 6 ? 1.15 : 1;
  return (1 + 0.6 * Math.cos((2 * Math.PI * (hour - 19)) / 24)) * weekend;
}

export interface SimulateHistoryOptions {
  seed?: number;
  /** The history ends at the UTC midnight at or before this instant (epoch ms). */
  now: number;
  days?: number;
  bucketMs?: number;
}

export function simulateReliabilityHistory({
  seed = 2811,
  now,
  days = 28,
  bucketMs = 5 * MINUTE_MS,
}: SimulateHistoryOptions): SimulatedHistory {
  const end = Math.floor(now / DAY_MS) * DAY_MS;
  const start = end - days * DAY_MS;
  const incidents = scriptIncidents(start).filter((i) => i.end <= end);
  const rng = createRng(seed);
  const services = MODELS.map((model) => {
    const thresholdMs = LATENCY_THRESHOLD_MS[model.service];
    const buckets: MetricsBucket[] = [];
    for (let t = start; t < end; t += bucketMs) {
      const active = incidents.filter(
        (i) => i.service === model.service && t < i.end && t + bucketMs > i.start,
      );
      const effect = <K extends 'errorRate' | 'latencyFactor' | 'cacheHitRate'>(key: K) =>
        active.find((i) => i[key] !== undefined)?.[key];
      const errorRate = effect('errorRate') ?? model.errorRate;
      const errorCode = active.find((i) => i.errorCode)?.errorCode ?? null;
      const median = model.medianMs * (effect('latencyFactor') ?? 1);
      const cacheHitRate = effect('cacheHitRate') ?? model.cacheHitRate;

      const valid = poisson(rng, model.meanPerBucket * trafficFactor(t));
      const aborted = binomial(rng, valid, 0.004);
      const bad = binomial(rng, valid, errorRate);
      const good = valid - bad;
      const fastShare = normalCdf((Math.log(thresholdMs) - Math.log(median)) / model.sigma);
      const fastGood = binomial(rng, good, fastShare);
      const errorsByCode: ErrorCounts = {};
      let timeouts = 0;
      if (bad > 0) {
        if (errorCode) {
          errorsByCode[errorCode] = bad;
        } else {
          // Baseline failures: mostly dependency errors, some timeouts, a few bugs.
          const timeout = binomial(rng, bad, 0.25);
          const internal = binomial(rng, bad - timeout, 0.2);
          if (timeout) errorsByCode.TIMEOUT = timeout;
          if (internal) errorsByCode.INTERNAL = internal;
          if (bad - timeout - internal) errorsByCode.UNAVAILABLE = bad - timeout - internal;
        }
        timeouts = errorsByCode.TIMEOUT ?? 0;
      }
      const quantile = (z: number) =>
        good === 0 ? null : Math.round(median * Math.exp(model.sigma * z));
      const requests = valid + aborted;
      const cached = cacheHitRate > 0 ? binomial(rng, requests, cacheHitRate) : 0;
      const metrics: ServiceMetrics = {
        requests,
        aborted,
        valid,
        good,
        bad,
        fastGood,
        timeouts,
        errorsByCode,
        cacheHits: cached,
        cacheMisses: cacheHitRate > 0 ? requests - cached : 0,
        cacheBypassed: 0,
        // Every failed call made three attempts (two retries); a few succeeded on a retry.
        attempts: requests + 2 * bad + binomial(rng, good, 0.002),
        latencyMs: {
          p50: quantile(Z.p50),
          p95: quantile(Z.p95),
          p99: quantile(Z.p99),
          max: quantile(Z.max),
        },
      };
      buckets.push({ start: t, ...metrics });
    }
    return {
      service: model.service,
      latencyThresholdMs: thresholdMs,
      totals: totalsOf(buckets),
      buckets,
    };
  });

  const reservations = services.find((s) => s.service === 'reservations')!;
  return {
    seed,
    incidents: incidents.map(({ id, service, sli, label, start: s, end: e }) => ({
      id,
      service,
      sli,
      label,
      start: s,
      end: e,
    })),
    snapshot: {
      source: 'simulated',
      generatedAt: end,
      from: start,
      to: end,
      bucketMs,
      percentileMethod: 'model-quantile',
      firstRequestAt: start,
      lastRequestAt: end - bucketMs,
      services,
      reservationFailures: { ...reservations.totals.errorsByCode },
    },
  };
}

/**
 * Totals of simulated buckets. Percentiles cannot be added up, so the window's percentiles are
 * the request-weighted mean of the bucket percentiles: an approximation, labelled as such on
 * the dashboard and only ever used for simulated data.
 */
function totalsOf(buckets: readonly MetricsBucket[]): ServiceMetrics {
  const total: ServiceMetrics = {
    requests: 0,
    aborted: 0,
    valid: 0,
    good: 0,
    bad: 0,
    fastGood: 0,
    timeouts: 0,
    errorsByCode: {},
    cacheHits: 0,
    cacheMisses: 0,
    cacheBypassed: 0,
    attempts: 0,
    latencyMs: { p50: null, p95: null, p99: null, max: null },
  };
  const weighted = { p50: 0, p95: 0, p99: 0 };
  let max: number | null = null;
  for (const b of buckets) {
    total.requests += b.requests;
    total.aborted += b.aborted;
    total.valid += b.valid;
    total.good += b.good;
    total.bad += b.bad;
    total.fastGood += b.fastGood;
    total.timeouts += b.timeouts;
    total.cacheHits += b.cacheHits;
    total.cacheMisses += b.cacheMisses;
    total.attempts += b.attempts;
    for (const [code, count] of Object.entries(b.errorsByCode) as [ErrorCode, number][]) {
      total.errorsByCode[code] = (total.errorsByCode[code] ?? 0) + count;
    }
    if (b.latencyMs.p50 !== null) weighted.p50 += b.latencyMs.p50 * b.good;
    if (b.latencyMs.p95 !== null) weighted.p95 += b.latencyMs.p95 * b.good;
    if (b.latencyMs.p99 !== null) weighted.p99 += b.latencyMs.p99 * b.good;
    if (b.latencyMs.max !== null) max = Math.max(max ?? 0, b.latencyMs.max);
  }
  if (total.good > 0) {
    total.latencyMs = {
      p50: Math.round(weighted.p50 / total.good),
      p95: Math.round(weighted.p95 / total.good),
      p99: Math.round(weighted.p99 / total.good),
      max,
    };
  }
  return total;
}
