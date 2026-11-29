'use client';

import { Button, FieldError, useFieldIds } from '@stopover/ui';
import { useEffect, useRef, useState } from 'react';
import { randomUuid, systemClock, useServices } from '@/platform';
import { count, percent } from '../copy';
import {
  cleanUpWorkload,
  DEFAULT_WORKLOAD,
  planWorkload,
  runWorkload,
  WORKLOAD_LIMITS,
  WORKLOAD_MIX,
  type WorkloadProgress,
  type WorkloadSettings,
} from './workload';

function WholeNumber({
  label,
  value,
  min,
  max,
  suffix,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  const ids = useFieldIds();
  const [text, setText] = useState(String(value));
  const invalid = !/^\d+$/.test(text) || Number(text) < min || Number(text) > max;
  return (
    <div>
      <label htmlFor={ids.control} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={ids.control}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? ids.error : undefined}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = Number(next);
            onChange(/^\d+$/.test(next) && parsed >= min && parsed <= max ? parsed : null);
          }}
          className="block min-h-10 w-full rounded-control border border-control bg-paper pr-16 pl-2.5 text-base text-ink tabular hover:border-ink disabled:bg-mist disabled:text-slate aria-invalid:border-2 aria-invalid:border-critical"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-slate"
        >
          {suffix}
        </span>
      </div>
      {invalid ? <FieldError id={ids.error}>{`Enter ${min} to ${max}`}</FieldError> : null}
    </div>
  );
}

/**
 * Runs a workload through the real demo services from this tab, so the charts fill with
 * measurements. The label says what it is: this browser timing a simulated backend.
 */
export function WorkloadPanel({ onTick }: { onTick: () => void }) {
  const services = useServices();
  const [settings, setSettings] = useState<WorkloadSettings>(DEFAULT_WORKLOAD);
  const [draft, setDraft] = useState<{ requests: number | null; durationS: number | null }>({
    requests: DEFAULT_WORKLOAD.requests,
    durationS: DEFAULT_WORKLOAD.durationS,
  });
  const [progress, setProgress] = useState<WorkloadProgress | null>(null);
  const [cleaned, setCleaned] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const lastTick = useRef(0);
  const running = progress?.running === true;

  useEffect(() => () => controller.current?.abort(), []);

  const start = () => {
    if (draft.requests === null || draft.durationS === null || running) return;
    const next = { ...settings, requests: draft.requests, durationS: draft.durationS };
    setSettings(next);
    setCleaned(null);
    const abort = new AbortController();
    controller.current = abort;
    const plan = planWorkload(next, systemClock.today());
    void runWorkload(services, plan, {
      signal: abort.signal,
      newKey: randomUuid,
      onProgress: (p) => {
        setProgress(p);
        const now = performance.now();
        if (now - lastTick.current > 1_000) {
          lastTick.current = now;
          onTick();
        }
      },
    }).then(async () => {
      setCleaned(await cleanUpWorkload(services));
      onTick();
    });
  };

  const done = progress && !progress.running;
  const share = progress ? progress.finished / Math.max(1, progress.planned) : 0;

  return (
    <section
      aria-labelledby="workload-heading"
      className="rounded-panel border border-rule bg-paper p-4 sm:p-5"
    >
      <h3 id="workload-heading" className="display-tight text-2xl text-ink">
        Workload
      </h3>
      <p className="mt-1 text-sm text-ink">
        Sends requests through the same services the marketplace uses, at an even rate, whatever the
        answers are.
      </p>
      <p className="mt-2 rounded-control border border-rule bg-mist px-3 py-2 text-sm text-ink">
        Measured in your browser against the simulated backend. Not a benchmark.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <WholeNumber
          label="Requests"
          value={DEFAULT_WORKLOAD.requests}
          min={WORKLOAD_LIMITS.requests[0]}
          max={WORKLOAD_LIMITS.requests[1]}
          suffix="total"
          disabled={running}
          onChange={(requests) => setDraft((d) => ({ ...d, requests }))}
        />
        <WholeNumber
          label="Duration"
          value={DEFAULT_WORKLOAD.durationS}
          min={WORKLOAD_LIMITS.durationS[0]}
          max={WORKLOAD_LIMITS.durationS[1]}
          suffix="seconds"
          disabled={running}
          onChange={(durationS) => setDraft((d) => ({ ...d, durationS }))}
        />
      </div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-9 cursor-pointer items-center font-medium text-canal hover:underline">
          What it sends
        </summary>
        <ul className="mt-1 space-y-0.5 text-slate">
          {WORKLOAD_MIX.map((m) => (
            <li key={m.kind} className="flex justify-between gap-3">
              <span>{m.label}</span>
              <span className="tabular">{percent(m.share, 0)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-slate">
          Five cities and twelve stays, so repeated searches can hit the cache. Bookings use an
          anonymous workload id, never appear in your trips, and are cancelled straight away. At
          most 24 requests are in flight; any beyond that are skipped and counted.
        </p>
      </details>
      <div className="mt-4 flex gap-2">
        {running ? (
          <Button variant="danger" fullWidth onClick={() => controller.current?.abort()}>
            Stop
          </Button>
        ) : (
          <Button
            fullWidth
            aria-disabled={draft.requests === null || draft.durationS === null || undefined}
            onClick={start}
          >
            {done ? 'Run again' : 'Start workload'}
          </Button>
        )}
      </div>
      <div aria-live="polite" className="mt-3 text-sm">
        {progress ? (
          <>
            <div
              role="progressbar"
              aria-label="Workload progress"
              aria-valuemin={0}
              aria-valuemax={progress.planned}
              aria-valuenow={progress.finished}
              className="h-1.5 w-full overflow-hidden rounded-full bg-mist"
            >
              <div className="h-full rounded-full bg-ink" style={{ width: `${share * 100}%` }} />
            </div>
            <p className="mt-2 text-ink tabular">
              {running ? 'Running: ' : progress.stopped ? 'Stopped: ' : 'Finished: '}
              {count(progress.finished)} of {count(progress.planned)} done, {count(progress.failed)}{' '}
              ended in an error
              {progress.skipped > 0 ? `, ${count(progress.skipped)} skipped` : ''}.
            </p>
            {cleaned !== null && cleaned > 0 ? (
              <p className="mt-1 text-slate">
                Cancelled {count(cleaned)} workload reservation{cleaned === 1 ? '' : 's'} left
                confirmed by timeouts.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}
