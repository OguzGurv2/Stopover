'use client';

import {
  ServiceError,
  type ExperimentDefinition,
  type ExperimentStatus,
} from '@stopover/contracts';
import { formatCount, formatPercent, formatPoints, METRICS } from '@stopover/experimentation';
import { Badge, Button, Dialog, IconAlert, InlineMessage, type Tone } from '@stopover/ui';
import Link from 'next/link';
import { routes } from '@/lib/routes';
import { useState } from 'react';
import { useExperiments, usePlatform } from '@/platform';
import { ArmKey } from '../components/parts';

const STATUS: Record<ExperimentStatus, { tone: Tone; label: string }> = {
  draft: { tone: 'neutral', label: 'Draft' },
  running: { tone: 'positive', label: 'Running' },
  stopped: { tone: 'caution', label: 'Stopped' },
};

const DATE_TIME = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * The experiment as configured, with its live status in this browser and the start/stop
 * control. `definition` is the static config (pre-rendered); the live status replaces it once
 * the experiment service has answered.
 */
export function ExperimentHeader({ definition }: { definition: ExperimentDefinition }) {
  const { services, mode } = usePlatform();
  const experiments = useExperiments();
  const live = experiments.definitions.find((d) => d.key === definition.key) ?? null;
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (status: ExperimentStatus) => {
    setPending(true);
    setError(null);
    try {
      await services.experiments.setExperimentStatus({ key: definition.key, status });
      await experiments.refresh();
      setConfirming(false);
    } catch (raw) {
      setError(ServiceError.is(raw) ? raw.message : 'The status could not be changed.');
    } finally {
      setPending(false);
    }
  };

  const control = definition.variants.find((v) => v.isControl);
  const plan = definition.plan;

  return (
    <section
      aria-labelledby="experiment-title"
      className="border-b border-rule bg-linear-to-b from-canal-tint to-paper"
    >
      <div className="mx-auto max-w-6xl px-4 pt-5 pb-6 sm:px-6 lg:pt-7">
        <nav aria-label="Breadcrumb" className="text-sm text-slate">
          <ol className="flex flex-wrap gap-x-2">
            <li>
              <Link href={routes.engineering()} className="text-canal hover:underline">
                Engineering
              </Link>
              <span aria-hidden="true" className="ml-2">
                /
              </span>
            </li>
            <li aria-current="page">Experiments</li>
          </ol>
        </nav>
        <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
          <div className="min-w-0">
            <h1 id="experiment-title" className="display-tight text-4xl text-ink sm:text-5xl">
              {definition.name}
            </h1>
            <p className="mt-2 max-w-[68ch] text-base text-ink">{definition.hypothesis}</p>
            <dl className="mt-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
              <div>
                <dt className="text-slate">Variants</dt>
                {definition.variants.map((v, index) => (
                  <dd key={v.key} className="mt-0.5 flex items-center justify-between gap-3">
                    <ArmKey variant={{ letter: 'AB'[index] ?? '?', variant: v }} index={index} />
                    <span className="text-ink tabular">
                      {formatPercent(v.weightBps / 10_000, 0)}
                    </span>
                  </dd>
                ))}
              </div>
              <div>
                <dt className="text-slate">Metrics</dt>
                <dd className="mt-0.5 text-ink">
                  Primary: {METRICS[definition.metrics.primary].label.toLowerCase()}
                </dd>
                {definition.metrics.secondary.map((m) => (
                  <dd key={m} className="text-ink">
                    Secondary: {METRICS[m].label.toLowerCase()}
                  </dd>
                ))}
                {definition.metrics.guardrails.map((g) => (
                  <dd key={g.metric} className="text-ink">
                    Guardrail: {METRICS[g.metric].label.toLowerCase()}, at most{' '}
                    {formatPoints(g.maxIncrease, 0, { sign: false })} higher
                  </dd>
                ))}
              </div>
              <div>
                <dt className="text-slate">Plan, fixed horizon</dt>
                <dd className="mt-0.5 text-ink">
                  {formatCount(plan.sampleSizePerVariant)} participants per variant
                </dd>
                <dd className="text-slate">
                  Baseline {formatPercent(plan.baselineRate, 1)}, MDE{' '}
                  {formatPoints(plan.minimumDetectableEffect, 1)} (
                  {formatPercent(plan.minimumDetectableEffect / plan.baselineRate, 0)} relative), α{' '}
                  {plan.alpha}, power {formatPercent(plan.power, 0)}
                </dd>
              </div>
              <div>
                <dt className="text-slate">Traffic allocation</dt>
                <dd className="mt-0.5 text-ink">
                  {formatPercent(definition.trafficAllocationBps / 10_000, 0)} of participants
                </dd>
              </div>
              <div>
                <dt className="text-slate">Assignment</dt>
                <dd className="mt-0.5 text-ink">
                  MurmurHash3 of salt, key and participant id; salt {definition.salt}
                </dd>
              </div>
              <div>
                <dt className="text-slate">Default when not running</dt>
                <dd className="mt-0.5 text-ink">
                  {control ? `${control.name} cards, no exposure logged` : 'The control'}
                </dd>
              </div>
            </dl>
          </div>

          <aside
            aria-label="Experiment status"
            className="self-start rounded-panel border border-rule bg-mist p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-medium text-slate">
                {mode === 'local' ? 'Status on the local API' : 'Status in this browser'}
              </h2>
              {live ? (
                <Badge tone={STATUS[live.status].tone}>{STATUS[live.status].label}</Badge>
              ) : (
                <Badge>{experiments.status === 'error' ? 'Unavailable' : 'Loading'}</Badge>
              )}
            </div>
            <p className="mt-2 min-h-10 text-sm text-ink" aria-live="polite">
              {live
                ? live.status === 'running'
                  ? `Run started ${live.startedAt ? DATE_TIME.format(new Date(live.startedAt)) : 'at an unknown time'}. Search results serve each participant their variant.`
                  : live.status === 'stopped'
                    ? `Stopped ${live.stoppedAt ? DATE_TIME.format(new Date(live.stoppedAt)) : ''}. Everyone sees the standard cards and no exposures are logged.`
                    : 'Not started. Everyone sees the standard cards.'
                : experiments.status === 'error'
                  ? 'The experiment service did not answer; search results fall back to the standard cards.'
                  : 'Reading the status…'}
            </p>
            <div className="mt-3">
              {live?.status === 'running' ? (
                <Button variant="danger" fullWidth onClick={() => setConfirming(true)}>
                  Stop experiment
                </Button>
              ) : live ? (
                <Button
                  variant="primary"
                  fullWidth
                  pending={pending}
                  onClick={() => void change('running')}
                >
                  {live.status === 'stopped' ? 'Start a new run' : 'Start experiment'}
                </Button>
              ) : null}
            </div>
            <p className="mt-3 text-xs text-slate">
              {mode === 'local'
                ? 'The local API stores changes for all connected browsers.'
                : 'Start and stop are stored in this browser only. Other visitors and other browsers keep the configured status.'}
            </p>
            {error ? (
              <InlineMessage className="mt-3" tone="critical" live="assertive">
                {error}
              </InlineMessage>
            ) : null}
          </aside>
        </div>
      </div>
      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={
          mode === 'local'
            ? 'Stop the experiment on the local API?'
            : 'Stop the experiment in this browser?'
        }
        description="Search results will show the standard cards and log no exposures. The analysis ends at the stop. Starting again later begins a new run, and this run's data will not count towards it."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Keep running
            </Button>
            <Button variant="danger" pending={pending} onClick={() => void change('stopped')}>
              <IconAlert size={18} />
              Stop experiment
            </Button>
          </>
        }
      />
    </section>
  );
}
