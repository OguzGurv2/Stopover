import {
  ERROR_CODES,
  type ErrorCounts,
  type MetricSource,
  type ReliabilitySnapshot,
} from '@stopover/contracts';
import { BAD_EVENT_CODES, sliRatio } from '@stopover/domain';
import { cx, IconAlert, IconCheck, IconInfo } from '@stopover/ui';
import { amount, count, duration, ms, percent, SERVICE_LABEL } from '../copy';
import type { PlateState, SloView } from '../model';
import { numClass, Panel, SourceTag, tableClass, tdClass, thClass } from '../components/parts';

const STRIPE = {
  idle: 'bg-white/40',
  positive: 'bg-positive-on-ink',
  caution: 'bg-caution-on-ink',
  critical: 'bg-critical-on-ink',
} as const;
const ICON_COLOUR = {
  idle: 'text-white/70',
  positive: 'text-positive-on-ink',
  caution: 'text-caution-on-ink',
  critical: 'text-critical-on-ink',
} as const;

/** The one loud element: the most urgent thing about the objectives, on an ink plate. */
export function AlertPlate({ plate, source }: { plate: PlateState; source: MetricSource }) {
  const Icon = plate.tone === 'positive' ? IconCheck : plate.tone === 'idle' ? IconInfo : IconAlert;
  return (
    <section
      aria-labelledby={`plate-${source}`}
      aria-live="polite"
      className="overflow-hidden rounded-panel border border-ink"
    >
      <div className="flex items-stretch bg-ink text-white">
        <span aria-hidden="true" className={cx('w-2.5 shrink-0', STRIPE[plate.tone])} />
        <div className="flex-1 px-4 py-3 sm:px-5">
          <h3 id={`plate-${source}`} className="flex items-start gap-2.5">
            <Icon size={22} className={cx('mt-0.5 shrink-0', ICON_COLOUR[plate.tone])} />
            <span className="display-tight text-2xl leading-tight sm:text-3xl">{plate.title}</span>
          </h3>
          <p className="mt-1 max-w-[72ch] pl-8 text-sm text-white/85">{plate.detail}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * SLI, SLO and error budget defined in one line each, with the numbers this page is showing
 * for search availability, so the words have something concrete to point at.
 */
export function Explainer({ view, source }: { view: SloView | null; source: MetricSource | null }) {
  const b = view?.evaluation.budget;
  const has = view && b && view.counts.valid > 0;
  return (
    <section aria-labelledby="explainer-heading" className="mt-6 border-t border-rule pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="explainer-heading" className="text-base font-semibold text-ink">
          Three words, with this page&rsquo;s numbers for search availability
        </h2>
        {source ? <SourceTag source={source} /> : null}
      </div>
      <dl className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-3">
        <div>
          <dt className="display-tight text-xl text-ink">SLI: what is measured</dt>
          <dd className="mt-1 text-sm text-ink">
            The share of valid search requests that got an answer.{' '}
            {has
              ? `${count(view.counts.good)} of ${count(view.counts.valid)}: ${percent(view.evaluation.sli)}.`
              : 'Nothing measured yet.'}
          </dd>
        </div>
        <div>
          <dt className="display-tight text-xl text-ink">SLO: what is promised</dt>
          <dd className="mt-1 text-sm text-ink">
            A target for the SLI over a window: at least {percent(view?.target ?? 0.995, 1)} over{' '}
            {duration(b?.windowMs ?? 28 * 86_400_000)}.{' '}
            {has ? (view.evaluation.met ? 'Met right now.' : 'Missed right now.') : ''}
          </dd>
        </div>
        <div>
          <dt className="display-tight text-xl text-ink">Error budget: what may fail</dt>
          <dd className="mt-1 text-sm text-ink">
            The rest: {percent(1 - (view?.target ?? 0.995), 1)} of requests.{' '}
            {has
              ? `Here ${amount(b.allowedBad)} failures are allowed and ${amount(b.bad)} happened, so ${b.exhausted ? 'the budget is spent' : `${percent(b.remaining, 0)} is left`}.`
              : ''}
          </dd>
        </div>
      </dl>
      <p className="mt-3 max-w-[90ch] text-sm text-slate">
        Only failures of the system count against it: unavailable, internal error and timeout.
        &ldquo;Sold out&rdquo;, a lost race for the last room or a changed price are correct
        answers, and requests you abandoned are not counted at all.
      </p>
    </section>
  );
}

/** Per service: traffic, outcomes, latency, cache and retries. */
export function ServiceTable({ snapshot }: { snapshot: ReliabilitySnapshot }) {
  const modelled = snapshot.percentileMethod === 'model-quantile';
  return (
    <Panel
      title="Services"
      source={snapshot.source}
      description={
        <>
          Succeeded is the availability SLI: correct answers such as &ldquo;sold out&rdquo; count as
          success. Errors counts every error code; only the bad ones count against an objective.
          Latency is of good requests,{' '}
          {modelled
            ? 'read off the simulation’s latency model (window values are request-weighted means of 5-minute percentiles).'
            : 'nearest-rank percentiles of measured durations.'}
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <caption className="sr-only">Requests, outcomes and latency per service</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Service
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Requests
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Succeeded
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Errors
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Timeouts
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                p50
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                p95
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                p99
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Cache hits
              </th>
              <th scope="col" className={cx(thClass, numClass)}>
                Attempts per request
              </th>
            </tr>
          </thead>
          <tbody>
            {snapshot.services.map(({ service, totals: t }) => {
              const errors = Object.values(t.errorsByCode).reduce((a, n) => a + (n ?? 0), 0);
              const lookups = t.cacheHits + t.cacheMisses + t.cacheBypassed;
              return (
                <tr key={service}>
                  <th scope="row" className={cx(tdClass, 'font-medium')}>
                    {SERVICE_LABEL[service]}
                  </th>
                  <td className={cx(tdClass, numClass)}>{count(t.requests)}</td>
                  <td className={cx(tdClass, numClass)}>{percent(sliRatio(t))}</td>
                  <td className={cx(tdClass, numClass)}>
                    {t.valid === 0 ? 'no data' : percent(errors / t.valid)}
                  </td>
                  <td className={cx(tdClass, numClass)}>{count(t.timeouts)}</td>
                  <td className={cx(tdClass, numClass)}>{ms(t.latencyMs.p50)}</td>
                  <td className={cx(tdClass, numClass)}>{ms(t.latencyMs.p95)}</td>
                  <td className={cx(tdClass, numClass)}>{ms(t.latencyMs.p99)}</td>
                  <td className={cx(tdClass, numClass)}>
                    {lookups === 0 ? 'not cached' : percent(t.cacheHits / lookups, 0)}
                  </td>
                  <td className={cx(tdClass, numClass)}>
                    {t.requests === 0 ? 'no data' : (t.attempts / t.requests).toFixed(2)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const CODE_MEANING: Partial<Record<(typeof ERROR_CODES)[number], string>> = {
  NOT_AVAILABLE: 'Sold out for some night when checked',
  RESERVATION_CONFLICT: 'Lost a race for the last unit',
  PRICE_CHANGED: 'Total changed; guest asked to confirm',
  VALIDATION_FAILED: 'Invalid request',
  IDEMPOTENCY_KEY_REUSED: 'Same key, different booking',
  NOT_FOUND: 'Unknown stay or room',
  TIMEOUT: 'No answer before the deadline',
  UNAVAILABLE: 'Service or dependency down',
  INTERNAL: 'Unexpected failure',
};

/** Reservation creation by final error code: a business metric beside the SLO. */
export function ReservationFailures({
  failures,
  source,
}: {
  failures: ErrorCounts;
  source: MetricSource;
}) {
  const rows = ERROR_CODES.filter((code) => (failures[code] ?? 0) > 0);
  return (
    <Panel
      title="Reservation failures by code"
      source={source}
      description="Every failed reservation attempt, by its final error. Conflicts and sold-out rooms are tracked for the business but do not burn the error budget."
    >
      {rows.length === 0 ? (
        <p className="text-sm text-slate">No failed reservation attempts in this data.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <caption className="sr-only">Reservation failures by error code</caption>
            <thead>
              <tr>
                <th scope="col" className={thClass}>
                  Code
                </th>
                <th scope="col" className={thClass}>
                  Meaning
                </th>
                <th scope="col" className={cx(thClass, numClass)}>
                  Attempts
                </th>
                <th scope="col" className={thClass}>
                  Burns budget
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((code) => (
                <tr key={code}>
                  <th scope="row" className={cx(tdClass, 'font-medium')}>
                    {code}
                  </th>
                  <td className={tdClass}>{CODE_MEANING[code]}</td>
                  <td className={cx(tdClass, numClass)}>{count(failures[code] ?? 0)}</td>
                  <td className={tdClass}>{BAD_EVENT_CODES.has(code) ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
