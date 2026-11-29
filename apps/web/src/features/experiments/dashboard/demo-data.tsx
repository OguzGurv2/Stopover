'use client';

import { ServiceError, type ExperimentDefinition, type ProductEvent } from '@stopover/contracts';
import { analyseExperiment, assign, formatCount } from '@stopover/experimentation';
import { Button, InlineMessage, LinkButton } from '@stopover/ui';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { routes } from '@/lib/routes';
import { isAbortError, useParticipantId, usePlatform } from '@/platform';
import { AnalysisReport } from '../report/analysis-report';

type Load =
  | { status: 'loading' }
  | { status: 'ready'; events: ProductEvent[] }
  | { status: 'error'; error: ServiceError };

const TIME = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });

/**
 * The analysis of real clicks in this browser: the same code as the simulated tab, run on the
 * events the demo recorded in IndexedDB. With one participant it can never be decision-ready;
 * it is here to show the rules working on real data.
 */
export function DemoData({ definition }: { definition: ExperimentDefinition }) {
  const platform = usePlatform();
  const localMode = platform.mode === 'local';
  const participantId = useParticipantId();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    platform.services.events
      .list(
        { source: platform.mode === 'local' ? 'local-api' : 'demo-interaction' },
        { signal: controller.signal },
      )
      .then(
        (events) => setLoad({ status: 'ready', events }),
        (error: unknown) => {
          if (isAbortError(error)) return;
          setLoad({
            status: 'error',
            error: ServiceError.is(error)
              ? error
              : new ServiceError('INTERNAL', 'Events could not be read'),
          });
        },
      );
    return () => controller.abort();
  }, [platform, attempt]);

  const events = load.status === 'ready' ? load.events : null;
  const analysis = useMemo(
    () =>
      events
        ? analyseExperiment(definition, events, {
            source: platform.mode === 'local' ? 'local-api' : 'demo-interaction',
          })
        : null,
    [definition, events, platform.mode],
  );

  const assignment = participantId ? assign(definition, participantId) : null;
  const myExposure = events?.find(
    (e) =>
      e.type === 'experiment_exposure' &&
      e.participantId === participantId &&
      e.properties.experimentKey === definition.key &&
      (definition.startedAt === null || e.occurredAt >= definition.startedAt),
  );
  const variantName = (key: string) => {
    const index = definition.variants.findIndex((v) => v.key === key);
    return `${'AB'[index] ?? '?'}, ${definition.variants[index]?.name ?? key}`;
  };

  return (
    <div className="space-y-5">
      <section
        aria-labelledby="you-heading"
        className="rounded-panel border border-rule bg-paper p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="you-heading" className="display-tight text-2xl text-ink">
              You, in this experiment
            </h3>
            <p className="mt-1 max-w-[68ch] text-sm text-slate">
              {localMode
                ? 'These numbers use interaction events recorded by the local API. Your assignment and exposure below belong to this browser.'
                : 'These numbers come only from events your own clicks recorded in this browser (IndexedDB). Nothing is sent anywhere, and simulated participants are never mixed in.'}
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={refresh}>
            Reload events
          </Button>
        </div>
        <dl className="mt-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-slate">Participant id</dt>
            <dd className="mt-0.5 break-all text-ink">{participantId ?? 'Reading…'}</dd>
            <dd className="text-xs text-slate">Random, anonymous, stored in this browser.</dd>
          </div>
          <div>
            <dt className="text-slate">Assignment</dt>
            <dd className="mt-0.5 text-ink">
              {!assignment
                ? 'Reading…'
                : assignment.enrolled
                  ? `${variantName(assignment.variantKey)} (allocation bucket ${assignment.bucket}, variant bucket ${assignment.variantBucket})`
                  : assignment.reason === 'not-running'
                    ? localMode
                      ? 'Not enrolled: the experiment is not running on the local API'
                      : 'Not enrolled: the experiment is not running in this browser'
                    : `Not enrolled: allocation bucket ${assignment.bucket ?? '?'} is outside the allocation`}
            </dd>
          </div>
          <div>
            <dt className="text-slate">Exposure in this run</dt>
            <dd className="mt-0.5 text-ink">
              {myExposure && myExposure.type === 'experiment_exposure'
                ? `${variantName(myExposure.properties.variantKey)}, logged ${TIME.format(new Date(myExposure.occurredAt))}`
                : events
                  ? 'None yet'
                  : 'Reading…'}
            </dd>
            {events && !myExposure ? (
              <dd className="mt-1">
                <Link
                  href={routes.search()}
                  className="text-sm font-medium text-canal hover:underline"
                >
                  Open the search results to be exposed
                </Link>
              </dd>
            ) : null}
          </div>
        </dl>
        {events ? (
          <p className="mt-4 text-sm text-slate">
            {formatCount(events.length)} event{events.length === 1 ? '' : 's'} recorded in this
            browser.
          </p>
        ) : null}
      </section>

      {load.status === 'error' ? (
        <InlineMessage
          tone="critical"
          title="Your events could not be read"
          live="assertive"
          action={
            <Button variant="secondary" size="sm" onClick={refresh}>
              Try again
            </Button>
          }
        >
          {load.error.message}
        </InlineMessage>
      ) : null}

      {analysis && analysis.accounting.received === 0 ? (
        <InlineMessage
          tone="info"
          title="No events yet"
          action={
            <LinkButton as={Link} href={routes.search()} variant="secondary" size="sm">
              Search stays
            </LinkButton>
          }
        >
          Search, open a stay and reserve; then come back. Every click becomes an event that this
          analysis counts or, with a reason, excludes.
        </InlineMessage>
      ) : null}

      {analysis ? (
        <AnalysisReport analysis={analysis} source={localMode ? 'local' : 'demo'} />
      ) : null}
    </div>
  );
}
