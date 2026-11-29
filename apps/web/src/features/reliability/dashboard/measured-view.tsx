'use client';

import {
  type ReliabilityService,
  type ReliabilitySnapshot,
  type ServiceError,
} from '@stopover/contracts';
import { Button, InlineMessage, SelectField } from '@stopover/ui';
import { useMemo, useState } from 'react';
import { TimeChart } from '../charts/time-chart';
import { clock, count, duration, ms, percent, SERVICE_LABEL } from '../copy';
import {
  DEMO_TIME_SCALE,
  errorRateRows,
  evaluateSlos,
  latencyRows,
  MEASURED_CHART_SPAN_MS,
  measuredFrame,
  plateFor,
  type SloSettings,
} from '../model';
import { Panel } from '../components/parts';
import { ScenarioControls } from '../scenarios/scenario-controls';
import { SloGrid, WindowControl } from '../slo/slo-grid';
import { WorkloadPanel } from '../workload/workload-panel';
import { AlertPlate, ReservationFailures, ServiceTable } from './summary';

const LATENCY_SERIES = [
  { label: 'p50', stroke: 'stroke-latency-p50', fill: 'bg-latency-p50 fill-latency-p50' },
  { label: 'p95', stroke: 'stroke-latency-p95', fill: 'bg-latency-p95 fill-latency-p95' },
  { label: 'p99', stroke: 'stroke-latency-p99', fill: 'bg-latency-p99 fill-latency-p99' },
] as const;
const ERROR_SERIES = [
  { label: 'Bad requests', stroke: 'stroke-ink', fill: 'bg-ink fill-ink' },
] as const;

function MeasuredCharts({
  snapshot,
  settings,
}: {
  snapshot: ReliabilitySnapshot;
  settings: SloSettings;
}) {
  const [service, setService] = useState<ReliabilityService>('search');
  const data = snapshot.services.find((s) => s.service === service);
  const now = snapshot.generatedAt;
  const first = snapshot.firstRequestAt ?? now;
  const from =
    Math.floor(Math.max(first, now - MEASURED_CHART_SPAN_MS) / snapshot.bucketMs) *
    snapshot.bucketMs;
  // The newest point is drawn at its bucket's midpoint, which can be after now.
  const bucketEnd = (Math.floor(now / snapshot.bucketMs) + 1) * snapshot.bucketMs;
  const to = Math.max(bucketEnd, from + 60_000);
  const latency = latencyRows(data?.buckets ?? [], from);
  const errors = errorRateRows(data?.buckets ?? [], from);
  const target =
    service === 'search' || service === 'reservations'
      ? settings.targets[service].availability
      : null;
  const span = to - from;
  const tickStepMs = span > 6 * 60_000 ? 120_000 : span > 2 * 60_000 ? 60_000 : 15_000;
  const p95s = latency.flatMap((r) => (typeof r.values[1] === 'number' ? [r.values[1]] : []));
  const worstBad = Math.max(0, ...errors.map((r) => r.values[0] ?? 0));

  return (
    <Panel
      title="Over time"
      source={snapshot.source}
      description={`The last ${duration(span)} of measurements in 5-second buckets. Gaps are buckets without requests.`}
      action={
        <SelectField
          label="Service"
          hideLabel
          fieldClassName="w-44"
          value={service}
          options={(Object.keys(SERVICE_LABEL) as ReliabilityService[]).map((s) => ({
            value: s,
            label: SERVICE_LABEL[s],
          }))}
          onChange={(event) => setService(event.target.value as ReliabilityService)}
        />
      }
    >
      {!data || latency.length === 0 ? (
        <p className="text-sm text-slate">
          No {SERVICE_LABEL[service].toLowerCase()} requests in this span. Start the workload or use
          the marketplace.
        </p>
      ) : (
        <div className="grid gap-8 xl:grid-cols-2">
          <div className="min-w-0">
            <h4 className="text-base font-semibold text-ink">Latency of good requests</h4>
            <p className="mb-2 text-sm text-slate">Nearest-rank percentiles per bucket.</p>
            <TimeChart
              rows={latency}
              series={LATENCY_SERIES}
              domain={[from, to]}
              bucketMs={snapshot.bucketMs}
              formatValue={ms}
              formatTime={clock}
              tickStepMs={tickStepMs}
              references={[
                {
                  value: data.latencyThresholdMs,
                  label: `${ms(data.latencyThresholdMs)} threshold`,
                },
              ]}
              label={`${SERVICE_LABEL[service]} latency over time`}
              summary={`${latency.length} buckets. Highest p95 ${ms(Math.max(...p95s, 0))}; threshold ${ms(data.latencyThresholdMs)}.`}
              tableCaption={`${SERVICE_LABEL[service]} latency percentiles per bucket`}
            />
          </div>
          <div className="min-w-0">
            <h4 className="text-base font-semibold text-ink">Error rate</h4>
            <p className="mb-2 text-sm text-slate">
              Bad requests (unavailable, internal, timeout) as a share of valid ones.
            </p>
            <TimeChart
              rows={errors}
              series={ERROR_SERIES}
              domain={[from, to]}
              bucketMs={snapshot.bucketMs}
              formatValue={(v) => `${Number((v * 100).toFixed(1))}%`}
              formatTime={clock}
              tickStepMs={tickStepMs}
              minYMax={0.05}
              references={
                target === null
                  ? []
                  : [
                      {
                        value: 1 - target,
                        label: `Allowed by the objective: ${percent(1 - target, 1)}`,
                      },
                    ]
              }
              label={`${SERVICE_LABEL[service]} error rate over time`}
              summary={`${errors.length} buckets. Worst bucket ${percent(worstBad, 1)} bad.`}
              tableCaption={`${SERVICE_LABEL[service]} share of bad requests per bucket`}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}

export function MeasuredReport({
  snapshot,
  settings,
  onSettingsChange,
}: {
  snapshot: ReliabilitySnapshot;
  settings: SloSettings;
  onSettingsChange: (next: SloSettings) => void;
}) {
  const frame = useMemo(() => measuredFrame(snapshot, settings), [snapshot, settings]);
  const views = useMemo(() => evaluateSlos(snapshot, settings, frame), [snapshot, settings, frame]);
  const windowNote =
    snapshot.source === 'measured-browser'
      ? `Demo time is compressed ${DEMO_TIME_SCALE} times: the window is the last ${duration(frame.windowMs / DEMO_TIME_SCALE)} of measurements, and a rule's hour is its last minute.`
      : 'Server measurements use elapsed time.';
  return (
    <>
      <AlertPlate plate={plateFor(views)} source={snapshot.source} />
      <WindowControl settings={settings} onChange={onSettingsChange} note={windowNote} />
      <SloGrid
        views={views}
        frame={frame}
        source={snapshot.source}
        settings={settings}
        onChange={onSettingsChange}
      />
      <MeasuredCharts snapshot={snapshot} settings={settings} />
      <ServiceTable snapshot={snapshot} />
      <ReservationFailures failures={snapshot.reservationFailures} source={snapshot.source} />
    </>
  );
}

/** Measurements from this browser, the failure scenarios and the workload that drive them. */
export function MeasuredView({
  snapshot,
  error,
  settings,
  onSettingsChange,
  onRefresh,
  onClear,
  localMode,
}: {
  snapshot: ReliabilitySnapshot | null;
  error: ServiceError | null;
  settings: SloSettings;
  onSettingsChange: (next: SloSettings) => void;
  onRefresh: () => void;
  onClear: () => void;
  localMode: boolean;
}) {
  const total = snapshot?.services.reduce((n, s) => n + s.totals.requests, 0) ?? 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-8">
      <div className="min-w-0 space-y-5">
        <ScenarioControls />
        <WorkloadPanel onTick={onRefresh} />
      </div>

      <div className="min-w-0 space-y-5">
        <div
          role="status"
          className="grid gap-x-4 gap-y-2 rounded-panel border border-rule bg-mist px-4 py-3 text-sm text-ink sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
        >
          <p>
            <span className="font-semibold">Measured in this browser</span>:{' '}
            {snapshot === null
              ? 'reading measurements…'
              : total === 0
                ? 'no requests yet.'
                : `${count(total)} requests from every tab since ${clock(snapshot.firstRequestAt!)} (${duration(snapshot.generatedAt - snapshot.firstRequestAt!)} of data).`}{' '}
            <span className="text-slate">
              {localMode
                ? 'Timed in this browser around calls to the local API, including network time and client retries.'
                : 'Timed around calls to the in-browser simulated backend.'}
            </span>
          </p>
          <Button
            variant="quiet"
            size="sm"
            className="justify-self-start"
            onClick={onClear}
            aria-disabled={total === 0 || undefined}
          >
            Clear measurements
          </Button>
        </div>

        {error ? (
          <InlineMessage tone="critical" title="Measurements could not be read" live="assertive">
            {error.message}
          </InlineMessage>
        ) : null}

        {snapshot ? (
          <MeasuredReport
            snapshot={snapshot}
            settings={settings}
            onSettingsChange={onSettingsChange}
          />
        ) : null}
      </div>
    </div>
  );
}
