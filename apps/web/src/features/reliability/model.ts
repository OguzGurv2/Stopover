import type {
  MetricsBucket,
  ReliabilityService,
  ReliabilitySnapshot,
  ServiceSnapshot,
} from '@stopover/contracts';
import {
  availabilityCounts,
  DAY_MS,
  evaluateBurnRateAlerts,
  evaluateSlo,
  HOUR_MS,
  latencyCounts,
  mergeAlertIntervals,
  replayBurnRateAlerts,
  SRE_WORKBOOK_RULES,
  sumWindow,
  type AlertEvaluation,
  type AlertInterval,
  type CountsBucket,
  type EventCounts,
  type SloEvaluation,
} from '@stopover/domain';
import { burn, percent, SERVICE_LABEL } from './copy';

/**
 * Everything the dashboard shows, computed from a snapshot with `@stopover/domain`. Pure, so
 * the numbers on screen are tested here rather than read off components.
 */
export type SliKind = 'availability' | 'latency';
export type SloService = Extract<ReliabilityService, 'search' | 'reservations'>;

export const SLO_SERVICES: readonly SloService[] = ['search', 'reservations'];
export const SLI_KINDS: readonly SliKind[] = ['availability', 'latency'];
export const WINDOW_DAYS = [7, 28, 30] as const;

export interface SloSettings {
  windowDays: number;
  targets: Record<SloService, Record<SliKind, number>>;
}

export const DEFAULT_SLO_SETTINGS: SloSettings = {
  windowDays: 28,
  targets: {
    search: { availability: 0.995, latency: 0.95 },
    reservations: { availability: 0.999, latency: 0.99 },
  },
};

/**
 * Demo time is compressed: one minute of measurements stands for one hour of a real window, so
 * the "last hour" of the fast-burn rule is the last 60 seconds and a 28-day window is the last
 * 11 hours 12 minutes.
 */
export const DEMO_TIME_SCALE = 60;
/** A burn-rate rule cannot fire on fewer requests than this in either of its windows. */
export const MIN_ALERT_EVENTS = 5;
/** The measured charts show this much recent history. */
export const MEASURED_CHART_SPAN_MS = 10 * 60_000;

export interface EvaluationFrame {
  /** Evaluation instant, epoch ms: windows end here. */
  now: number;
  /** Divide real windows by this to get the span of data they cover. */
  timeScale: number;
  /** The SLO window in real time. */
  windowMs: number;
  /** Data from here onwards counts towards the SLO window. */
  windowStart: number;
  minValidEvents: number;
}

export function measuredFrame(
  snapshot: ReliabilitySnapshot,
  settings: SloSettings,
): EvaluationFrame {
  const windowMs = settings.windowDays * DAY_MS;
  const timeScale = snapshot.source === 'measured-browser' ? DEMO_TIME_SCALE : 1;
  return {
    now: snapshot.generatedAt,
    timeScale,
    windowMs,
    windowStart: snapshot.generatedAt - windowMs / timeScale,
    minValidEvents: MIN_ALERT_EVENTS,
  };
}

/** The simulated history is evaluated at its end, over the last window (at most 28 days). */
export function simulatedFrame(
  snapshot: ReliabilitySnapshot,
  settings: SloSettings,
): EvaluationFrame {
  const windowMs = settings.windowDays * DAY_MS;
  return {
    now: snapshot.to,
    timeScale: 1,
    windowMs,
    windowStart: Math.max(snapshot.from, snapshot.to - windowMs),
    minValidEvents: 1,
  };
}

export function countsOf(metrics: MetricsBucket | ServiceSnapshot['totals'], kind: SliKind) {
  return kind === 'availability' ? availabilityCounts(metrics) : latencyCounts(metrics);
}

export function countsSeries(buckets: readonly MetricsBucket[], kind: SliKind): CountsBucket[] {
  return buckets.map((b) => ({ start: b.start, ...countsOf(b, kind) }));
}

export interface SloView {
  service: SloService;
  kind: SliKind;
  target: number;
  thresholdMs: number;
  counts: EventCounts;
  evaluation: SloEvaluation;
  alerts: AlertEvaluation[];
  /** The most severe rule firing now, if any. */
  firing: AlertEvaluation | null;
}

export function evaluateSlos(
  snapshot: ReliabilitySnapshot,
  settings: SloSettings,
  frame: EvaluationFrame,
): SloView[] {
  const views: SloView[] = [];
  for (const service of SLO_SERVICES) {
    const data = snapshot.services.find((s) => s.service === service);
    if (!data) continue;
    for (const kind of SLI_KINDS) {
      const target = settings.targets[service][kind];
      const series = countsSeries(data.buckets, kind);
      const counts = sumWindow(series, frame.windowStart, frame.now + 1);
      const alerts = evaluateBurnRateAlerts(series, {
        now: frame.now + 1,
        target,
        sloWindowMs: frame.windowMs,
        timeScale: frame.timeScale,
        minValidEvents: frame.minValidEvents,
        bucketMs: snapshot.bucketMs,
      });
      const firing =
        alerts.find((a) => a.firing && a.rule.severity === 'page') ??
        alerts.find((a) => a.firing) ??
        null;
      views.push({
        service,
        kind,
        target,
        thresholdMs: data.latencyThresholdMs,
        counts,
        evaluation: evaluateSlo(counts, { target, windowMs: frame.windowMs }),
        alerts,
        firing,
      });
    }
  }
  return views;
}

export function sloName(view: Pick<SloView, 'service' | 'kind'>): string {
  return `${SERVICE_LABEL[view.service]} ${view.kind}`;
}

export type PlateTone = 'idle' | 'positive' | 'caution' | 'critical';

export interface PlateState {
  tone: PlateTone;
  title: string;
  detail: string;
}

/** The one loud summary at the top of a view: the most urgent thing about the objectives. */
export function plateFor(views: readonly SloView[]): PlateState {
  const measured = views.filter((v) => v.counts.valid > 0);
  if (measured.length === 0) {
    return {
      tone: 'idle',
      title: 'Nothing measured yet',
      detail: 'Use the marketplace in any tab or start the workload, and these objectives fill in.',
    };
  }
  const page = measured.find((v) => v.firing?.rule.severity === 'page');
  if (page?.firing) {
    return {
      tone: 'critical',
      title: `Paging: ${sloName(page)} is burning its budget ${burn(page.firing.long.burnRate)} too fast`,
      detail: `${page.firing.rule.label} rule: at least ${burn(page.firing.threshold)} over both of its windows. At this rate the whole ${durationDays(page)} budget lasts ${lastsFor(page)}.`,
    };
  }
  const ticket = measured.find((v) => v.firing);
  if (ticket?.firing) {
    return {
      tone: 'caution',
      title: `Ticket: ${sloName(ticket)} is spending its budget faster than it lasts`,
      detail: `${ticket.firing.rule.label} rule at ${burn(ticket.firing.long.burnRate)}, threshold ${burn(ticket.firing.threshold)}. Worth fixing this week, not tonight.`,
    };
  }
  const exhausted = measured.find((v) => v.evaluation.budget.exhausted);
  if (exhausted) {
    return {
      tone: 'critical',
      title: `${sloName(exhausted)}: error budget spent`,
      detail: `${percent(exhausted.evaluation.sli)} against an objective of ${percent(exhausted.target, 1)}. An error-budget policy would pause risky releases until it recovers.`,
    };
  }
  const low = measured
    .filter((v) => (v.evaluation.budget.remaining ?? 1) < 0.25)
    .sort((a, b) => (a.evaluation.budget.remaining ?? 1) - (b.evaluation.budget.remaining ?? 1))[0];
  if (low) {
    return {
      tone: 'caution',
      title: `${sloName(low)}: ${percent(low.evaluation.budget.remaining, 0)} of the error budget left`,
      detail: 'Every objective is met and no alert is firing, but there is little room left.',
    };
  }
  const missing = SLO_SERVICES.filter(
    (service) => !measured.some((v) => v.service === service),
  ).map((service) => SERVICE_LABEL[service].toLowerCase());
  return {
    tone: 'positive',
    title:
      measured.length === 4
        ? 'All four objectives met'
        : measured.length === 2
          ? 'Both measured objectives met'
          : `All ${measured.length} measured objectives met`,
    detail: `No burn-rate alert is firing.${missing.length > 0 ? ` Nothing measured for ${missing.join(' or ')} yet.` : ''}`,
  };
}

function durationDays(view: SloView): string {
  return `${Math.round(view.evaluation.budget.windowMs / DAY_MS)}-day`;
}

function lastsFor(view: SloView): string {
  const rate = view.firing?.long.burnRate;
  if (!rate) return 'indefinitely';
  const hours = view.evaluation.budget.windowMs / HOUR_MS / rate;
  return hours >= 48 ? `${Math.round(hours / 24)} days` : `${Math.max(1, Math.round(hours))} hours`;
}

export interface BurnDownPoint {
  t: number;
  /** Share of the window's budget left after this point; negative once overspent. */
  remaining: number;
}

export interface BurnDown {
  points: BurnDownPoint[];
  totalValid: number;
  allowedBad: number;
  bad: number;
}

/**
 * Budget left over a fixed window, step by step. The budget is (1 − target) of every valid
 * request in the window, which is known here because the history is complete (a live system
 * would use a forecast of the window's traffic).
 */
export function burnDown(
  service: ServiceSnapshot,
  kind: SliKind,
  target: number,
  frame: EvaluationFrame,
  stepMs = HOUR_MS,
): BurnDown {
  const series = countsSeries(service.buckets, kind).filter(
    (b) => b.start >= frame.windowStart && b.start < frame.now,
  );
  const totalValid = series.reduce((sum, b) => sum + b.valid, 0);
  const allowedBad = (1 - target) * totalValid;
  const points: BurnDownPoint[] = [{ t: frame.windowStart, remaining: 1 }];
  let bad = 0;
  let next = frame.windowStart + stepMs;
  for (const bucket of series) {
    while (bucket.start >= next) {
      points.push({ t: next, remaining: allowedBad > 0 ? 1 - bad / allowedBad : 1 });
      next += stepMs;
    }
    bad += bucket.valid - bucket.good;
  }
  points.push({ t: frame.now, remaining: allowedBad > 0 ? 1 - bad / allowedBad : 1 });
  return { points, totalValid, allowedBad, bad };
}

export interface AlertLogEntry extends AlertInterval {
  label: string;
  flaps: number;
}

/** Alerts that fired in the window, flapping re-fires joined (gap ≤ the rule's short window). */
export function alertLog(
  service: ServiceSnapshot,
  kind: SliKind,
  target: number,
  frame: EvaluationFrame,
  bucketMs: number,
): AlertLogEntry[] {
  const raw = replayBurnRateAlerts(countsSeries(service.buckets, kind), {
    bucketMs,
    target,
    sloWindowMs: frame.windowMs,
  }).filter((a) => a.firedAt >= frame.windowStart);
  return SRE_WORKBOOK_RULES.flatMap((rule) =>
    mergeAlertIntervals(
      raw.filter((a) => a.ruleId === rule.id),
      rule.shortWindowMs,
    ).map((a) => ({ ...a, label: rule.label })),
  ).sort((a, b) => a.firedAt - b.firedAt);
}

export interface SeriesRow {
  t: number;
  values: (number | null)[];
  /** Valid requests in the bucket, for the table view. */
  valid: number;
}

/** p50, p95 and p99 of good requests per bucket (null where a bucket had none). */
export function latencyRows(buckets: readonly MetricsBucket[], from: number): SeriesRow[] {
  return buckets
    .filter((b) => b.start >= from)
    .map((b) => ({
      t: b.start,
      values: [b.latencyMs.p50, b.latencyMs.p95, b.latencyMs.p99],
      valid: b.valid,
    }));
}

/** Bad requests as a share of valid ones, per bucket. */
export function errorRateRows(buckets: readonly MetricsBucket[], from: number): SeriesRow[] {
  return buckets
    .filter((b) => b.start >= from)
    .map((b) => ({ t: b.start, values: [b.valid === 0 ? null : b.bad / b.valid], valid: b.valid }));
}
