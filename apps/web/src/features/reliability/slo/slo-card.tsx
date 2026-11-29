'use client';

import { Badge, cx, FieldError, useFieldIds, type Tone } from '@stopover/ui';
import { useState } from 'react';
import { amount, burn, count, duration, ms, percent, targetText } from '../copy';
import type { EvaluationFrame, SloView } from '../model';
import { BudgetMeter, ScrollArea, tableClass, tdClass, thClass } from '../components/parts';

/** An objective in percent, 50 to 99.999. Keeps what was typed until it is valid. */
function TargetInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (target: number) => void;
}) {
  const ids = useFieldIds();
  const [text, setText] = useState(targetText(value));
  const [synced, setSynced] = useState(value);
  const [error, setError] = useState<string | null>(null);
  if (synced !== value) {
    setSynced(value);
    if (Number(text) / 100 !== value) {
      setText(targetText(value));
      setError(null);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <label htmlFor={ids.control} className="text-sm text-slate">
        {label}
      </label>
      <div className="relative w-24">
        <input
          id={ids.control}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          onChange={(event) => {
            const next = event.target.value.replace(',', '.');
            setText(next);
            const parsed = Number(next);
            if (next.trim() === '' || !Number.isFinite(parsed) || parsed < 50 || parsed >= 100) {
              setError('Enter 50 to 99.999');
              return;
            }
            setError(null);
            onChange(Math.round(parsed * 1_000) / 100_000);
          }}
          className="block min-h-9 w-full rounded-control border border-control bg-paper pr-7 pl-2.5 text-base text-ink tabular hover:border-ink aria-invalid:border-2 aria-invalid:border-critical"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-slate"
        >
          %
        </span>
      </div>
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
    </div>
  );
}

/** One SLO: its SLI, the objective, the budget, how fast it burns and whether anyone is paged. */
export function SloCard({
  view,
  frame,
  onTargetChange,
}: {
  view: SloView;
  frame: EvaluationFrame;
  onTargetChange: (target: number) => void;
}) {
  const { evaluation, counts, kind } = view;
  const budget = evaluation.budget;
  const isLatency = kind === 'latency';
  const status: { tone: Tone; label: string } =
    evaluation.met === null
      ? { tone: 'neutral', label: 'No data' }
      : evaluation.met
        ? { tone: 'positive', label: 'Met' }
        : { tone: 'critical', label: 'Not met' };
  const fast = view.alerts[0];
  const failures = isLatency ? 'slow requests' : 'failed requests';
  const title = isLatency ? `Latency, within ${ms(view.thresholdMs)}` : 'Availability';

  return (
    <article
      aria-label={`${title} objective`}
      className="flex flex-col rounded-panel border border-rule bg-paper p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-base font-semibold text-ink">{title}</h4>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>
      <p className="mt-2 display-tight text-4xl leading-none text-ink">{percent(evaluation.sli)}</p>
      <p className="mt-1 text-sm text-slate">
        {counts.valid === 0
          ? isLatency
            ? 'No good requests measured in the window yet.'
            : 'No valid requests measured in the window yet.'
          : isLatency
            ? `${count(counts.good)} of ${count(counts.valid)} good requests within ${ms(view.thresholdMs)}`
            : `${count(counts.good)} of ${count(counts.valid)} valid requests succeeded`}
      </p>
      <div className="mt-3">
        <TargetInput
          label={isLatency ? 'Objective, share within threshold' : 'Objective'}
          value={view.target}
          onChange={onTargetChange}
        />
      </div>

      <div className="mt-4 border-t border-rule pt-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-medium text-ink">Error budget</p>
          <p
            className={cx(
              'text-sm font-semibold tabular',
              budget.exhausted ? 'text-critical' : 'text-ink',
            )}
          >
            {budget.remaining === null
              ? 'no data'
              : budget.exhausted
                ? budget.remainingBad < -1e-9
                  ? 'Overspent'
                  : 'Spent'
                : `${percent(budget.remaining, 0)} left`}
          </p>
        </div>
        <div className="mt-1.5">
          <BudgetMeter remaining={budget.remaining} label={`${title} error budget left`} />
        </div>
        <p className="mt-1.5 text-sm text-slate">
          {counts.valid === 0
            ? `${percent(1 - view.target, 1)} of requests may fail; nothing measured yet.`
            : `${amount(budget.bad)} of ${amount(budget.allowedBad)} allowed ${failures} used (${percent(1 - view.target, budget.allowedBad < 10 ? 2 : 1)} of ${count(counts.valid)}).`}
        </p>
        <p className="mt-1 text-sm text-slate">
          As time: {duration(budget.allowedDowntimeMs)} of{' '}
          {isLatency ? 'every request being slow' : 'complete outage'} per{' '}
          {duration(budget.windowMs)}
          {budget.consumedDowntimeMs !== null && budget.consumedDowntimeMs > 0
            ? `; used the equivalent of ${duration(budget.consumedDowntimeMs)}.`
            : '.'}
        </p>
      </div>

      <div className="mt-4 border-t border-rule pt-3">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
          <dt className="text-slate">
            Burn rate, last {duration(fast!.rule.longWindowMs * frame.timeScale)}
          </dt>
          <dd className="text-right font-semibold text-ink tabular">{burn(fast!.long.burnRate)}</dd>
          <dt className="text-slate">
            Last {duration(fast!.rule.shortWindowMs * frame.timeScale)}
          </dt>
          <dd className="text-right font-semibold text-ink tabular">
            {burn(fast!.short.burnRate)}
          </dd>
        </dl>
        {frame.timeScale > 1 ? (
          <p className="mt-1 text-xs text-slate">
            Demo time: the last {duration(fast!.rule.longWindowMs)} and{' '}
            {duration(fast!.rule.shortWindowMs)} of measurements.
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {view.firing ? (
            <Badge tone={view.firing.rule.severity === 'page' ? 'critical' : 'caution'}>
              {view.firing.rule.severity === 'page' ? 'Paging' : 'Ticket'}:{' '}
              {view.firing.rule.label.toLowerCase()}
            </Badge>
          ) : (
            <Badge>No alert</Badge>
          )}
        </div>
        <details className="mt-2">
          <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-medium text-canal hover:underline">
            Alert rules
          </summary>
          <ScrollArea label="Alert rules table" className="mt-1">
            <table className={tableClass}>
              <caption className="sr-only">Burn-rate alert rules for this objective</caption>
              <thead>
                <tr>
                  <th scope="col" className={thClass}>
                    Rule
                  </th>
                  <th scope="col" className={thClass}>
                    Fires at
                  </th>
                  <th scope="col" className={thClass}>
                    Long
                  </th>
                  <th scope="col" className={thClass}>
                    Short
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.alerts.map((a) => (
                  <tr key={a.rule.id}>
                    <th scope="row" className={cx(tdClass, 'font-normal')}>
                      {a.rule.label}
                      <span className="block text-xs text-slate">
                        {a.rule.severity}, {duration(a.rule.longWindowMs * frame.timeScale)} and{' '}
                        {duration(a.rule.shortWindowMs * frame.timeScale)}
                      </span>
                    </th>
                    <td className={tdClass}>{burn(a.threshold)}</td>
                    <td className={cx(tdClass, a.firing && 'font-semibold')}>
                      {burn(a.long.burnRate)}
                    </td>
                    <td className={cx(tdClass, a.firing && 'font-semibold')}>
                      {burn(a.short.burnRate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate">
              A rule fires when both windows burn at or above its threshold:{' '}
              {burn(view.alerts[0]?.threshold ?? null)} means 2% of a {duration(budget.windowMs)}{' '}
              budget gone in an hour.
              {frame.timeScale > 1
                ? ` Windows are compressed ${frame.timeScale} times, and a rule needs at least ${frame.minValidEvents} requests in each window.`
                : ''}
            </p>
          </ScrollArea>
        </details>
      </div>
    </article>
  );
}
