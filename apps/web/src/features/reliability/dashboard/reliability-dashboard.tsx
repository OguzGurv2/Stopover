'use client';

import type { MetricSource } from '@stopover/contracts';
import { simulateReliabilityHistory, type SimulatedHistory } from '@stopover/domain';
import { Badge, Button, cx } from '@stopover/ui';
import Link from 'next/link';
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import { routes } from '@/lib/routes';
import { SCENARIO_LABELS, turnOffFaults, useActiveFaults, usePlatform, useToday } from '@/platform';
import {
  DEFAULT_SLO_SETTINGS,
  evaluateSlos,
  measuredFrame,
  simulatedFrame,
  type SloSettings,
} from '../model';
import { Panel } from '../components/parts';
import { LocalApiView } from './local-api-view';
import { MeasuredView } from './measured-view';
import { SimulatedView, SIMULATION_SEED } from './simulated-view';
import { Explainer } from './summary';
import { useSnapshot } from './use-snapshot';

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const TABS = [
  { id: 'measured', hash: '#measured', label: 'Measured in this browser', short: 'Measured' },
  { id: 'simulated', hash: '#simulated', label: 'Simulated 28 days', short: 'Simulated' },
  { id: 'local', hash: '#local-api', label: 'Local API', short: 'Local API' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const TAB_SOURCE: Record<TabId, MetricSource> = {
  measured: 'measured-browser',
  simulated: 'simulated',
  local: 'measured-local-api',
};

function ScenarioStatus() {
  const active = useActiveFaults();
  return (
    <aside
      aria-label="Failure scenarios in this browser"
      className="self-start rounded-panel border border-rule bg-mist p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-slate">Failure scenarios in this browser</h2>
        {active.length === 0 ? (
          <Badge>Off</Badge>
        ) : (
          <Badge tone="caution">{active.length} on</Badge>
        )}
      </div>
      <p className="mt-2 min-h-10 text-sm text-ink" aria-live="polite">
        {active.length === 0
          ? 'Every call reaches the simulated backend unchanged.'
          : `${active.map((id) => SCENARIO_LABELS[id]).join(', ')}. The marketplace in every tab shows a banner while this lasts.`}
      </p>
      {active.length > 0 ? (
        <Button className="mt-3" variant="secondary" fullWidth onClick={turnOffFaults}>
          Turn all off
        </Button>
      ) : null}
      <p className="mt-3 text-xs text-slate">
        Stored in this browser only. Other visitors never see your failures.
      </p>
    </aside>
  );
}

/**
 * /engineering/reliability/: SLIs against objectives, error budgets and burn-rate alerts for
 * three sources that are never combined: measurements from this browser, a simulated 28-day
 * history, and (in local mode) the API's own timings.
 */
export function ReliabilityDashboard() {
  const { services, mode } = usePlatform();
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => '',
  );
  const [chosen, setChosen] = useState<TabId | null>(null);
  const tab: TabId =
    chosen ?? (hash === '#simulated' ? 'simulated' : hash === '#local-api' ? 'local' : 'measured');
  const [settings, setSettings] = useState<SloSettings>(DEFAULT_SLO_SETTINGS);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = useCallback(() => setRefreshKey((n) => n + 1), []);
  const measured = useSnapshot(
    'measured-browser',
    settings.windowDays,
    tab === 'measured',
    refreshKey,
  );
  const local = useSnapshot('measured-local-api', settings.windowDays, tab === 'local', refreshKey);
  // Generated in this browser while the simulated tab is open (about 100 ms), ending at the
  // last midnight before today, so the same day always shows the same history.
  const today = useToday();
  const history = useMemo<SimulatedHistory | null>(
    () =>
      tab === 'simulated' && today
        ? simulateReliabilityHistory({
            seed: SIMULATION_SEED,
            now: Date.parse(`${today}T12:00:00Z`),
          })
        : null,
    [tab, today],
  );
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    measured: null,
    simulated: null,
    local: null,
  });

  const measuredSearch = useMemo(() => {
    if (!measured.snapshot) return null;
    return (
      evaluateSlos(measured.snapshot, settings, measuredFrame(measured.snapshot, settings)).find(
        (v) => v.service === 'search' && v.kind === 'availability',
      ) ?? null
    );
  }, [measured.snapshot, settings]);

  const select = (id: TabId, focus = false) => {
    setChosen(id);
    window.history.replaceState(window.history.state, '', TABS.find((t) => t.id === id)!.hash);
    if (focus) tabRefs.current[id]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((t) => t.id === tab);
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % TABS.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? TABS.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    select(TABS[next]!.id, true);
  };

  const simulatedSearch = useMemo(() => {
    if (!history) return null;
    return (
      evaluateSlos(history.snapshot, settings, simulatedFrame(history.snapshot, settings)).find(
        (v) => v.service === 'search' && v.kind === 'availability',
      ) ?? null
    );
  }, [history, settings]);

  const explained =
    tab === 'measured' ? measuredSearch : tab === 'simulated' ? simulatedSearch : null;

  return (
    <>
      <section
        aria-labelledby="reliability-title"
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
              <li aria-current="page">Reliability</li>
            </ol>
          </nav>
          <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
            <div className="min-w-0">
              <h1 id="reliability-title" className="display-tight text-4xl text-ink sm:text-5xl">
                Reliability
              </h1>
              <p className="mt-2 max-w-[68ch] text-base text-ink">
                How the marketplace&rsquo;s services behave against the objectives they should meet.
                Switch on a failure scenario, run the workload or use the site in another tab, and
                watch the error budget move.
              </p>
              <p className="mt-2 max-w-[68ch] text-sm text-slate">
                Demo windows and synthetic workloads do not establish production reliability. These
                numbers show how the measurements and the maths work, not how reliable a real
                service would be.
              </p>
            </div>
            <ScenarioStatus />
          </div>
          <Explainer view={explained} source={tab === 'local' ? null : TAB_SOURCE[tab]} />
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule">
          <div>
            <h2 className="display-tight text-3xl text-ink">Sources</h2>
            <p className="mt-1 mb-3 max-w-[68ch] text-sm text-slate">
              Three kinds of number, each labelled, never added together.
            </p>
          </div>
          <div role="tablist" aria-label="Data source" className="flex gap-1">
            {TABS.map((t) => {
              const isSelected = tab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={isSelected}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => select(t.id)}
                  onKeyDown={onKeyDown}
                  className={cx(
                    '-mb-px inline-flex min-h-11 items-center border-b-[3px] px-3 text-base font-medium',
                    isSelected
                      ? 'border-canal text-ink'
                      : 'border-transparent text-slate hover:text-ink',
                  )}
                >
                  <span className="sm:hidden">{t.short}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-6">
          {tab === 'measured' ? (
            <MeasuredView
              snapshot={measured.snapshot}
              error={measured.error}
              settings={settings}
              onSettingsChange={setSettings}
              onRefresh={refresh}
              localMode={mode === 'local'}
              onClear={() => {
                void services.metrics
                  .clearMeasurements({ source: 'measured-browser' })
                  .finally(refresh);
              }}
            />
          ) : tab === 'simulated' && history ? (
            <SimulatedView history={history} settings={settings} onSettingsChange={setSettings} />
          ) : tab === 'local' ? (
            <LocalApiView
              snapshot={local.snapshot}
              error={local.error}
              settings={settings}
              onSettingsChange={setSettings}
              onRefresh={refresh}
              localMode={mode === 'local'}
            />
          ) : null}
        </div>

        <Panel
          className="mt-10"
          title="What these numbers are not"
          description="Read before quoting anything on this page."
        >
          <ul className="max-w-[80ch] list-disc space-y-1.5 pl-5 text-base text-ink">
            <li>
              Demo windows and synthetic workloads do not establish production reliability. A few
              minutes in one browser, or a seeded simulation, say nothing about a service under real
              traffic.
            </li>
            <li>
              {mode === 'local'
                ? 'Browser measurements include network time, client retries and any enabled client-side faults. The API records each request it receives from any client.'
                : 'Browser measurements time a backend that runs inside this page, with simulated latency. They show the maths and failure handling for the demo.'}
            </li>
            <li>
              Time is compressed for browser measurements ({'one minute stands for one hour'}) so
              burn-rate windows fit a demo; the thresholds are the ones a real 28-day objective
              would use.
            </li>
            <li>
              Injected failures are labelled on every request they touch, and the marketplace shows
              a banner while any is on.
            </li>
          </ul>
        </Panel>
      </div>
    </>
  );
}
