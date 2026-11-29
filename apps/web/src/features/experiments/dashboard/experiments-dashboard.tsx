'use client';

import { SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import { cx } from '@stopover/ui';
import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useExperiments, usePlatform } from '@/platform';
import { DEFAULT_SETTINGS, type SimulatorSettings } from '../simulation/settings';
import { Assumptions } from './assumptions';
import { DemoData } from './demo-data';
import { ExperimentHeader } from './experiment-header';
import { PowerCalculator } from './power-calculator';
import { SimulatedData } from './simulated-data';

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const TABS = [
  { id: 'simulated', hash: '#simulated', label: 'Simulated participants', short: 'Simulated' },
  { id: 'demo', hash: '#your-data', label: 'Your demo interactions', short: 'Your demo data' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/**
 * The experiments dashboard. Two data sources, never blended: a seeded simulator (the main
 * view, where sample size and rates can be changed) and the events this browser actually
 * recorded. Both are analysed by the same code in `@stopover/experimentation`.
 */
export function ExperimentsDashboard() {
  const definition = SEARCH_CARD_EXPERIMENT;
  const experiments = useExperiments();
  const { mode } = usePlatform();
  const live = experiments.definitions.find((d) => d.key === definition.key) ?? definition;
  // The URL hash (#your-data) opens the demo tab directly; a click then takes over.
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash,
    () => '',
  );
  const [chosen, setChosen] = useState<TabId | null>(null);
  const tab: TabId = chosen ?? (hash === '#your-data' ? 'demo' : 'simulated');
  const [settings, setSettings] = useState<SimulatorSettings>(DEFAULT_SETTINGS);
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ simulated: null, demo: null });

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

  return (
    <>
      <ExperimentHeader definition={definition} />
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-rule">
          <div>
            <h2 className="display-tight text-3xl text-ink">Results</h2>
            <p className="mt-1 mb-3 max-w-[68ch] text-sm text-slate">
              Two sources, analysed by the same code and never combined.
            </p>
          </div>
          <div role="tablist" aria-label="Data source" className="flex gap-1">
            {TABS.map((t) => {
              const selected = tab === t.id;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${t.id}`}
                  aria-selected={selected}
                  aria-controls={`panel-${t.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => select(t.id)}
                  onKeyDown={onKeyDown}
                  className={cx(
                    '-mb-px inline-flex min-h-11 items-center border-b-[3px] px-3 text-base font-medium',
                    selected
                      ? 'border-canal text-ink'
                      : 'border-transparent text-slate hover:text-ink',
                  )}
                >
                  <span className="sm:hidden">
                    {t.id === 'demo' && mode === 'local' ? 'Local API data' : t.short}
                  </span>
                  <span className="hidden sm:inline">
                    {t.id === 'demo' && mode === 'local' ? 'Local API interactions' : t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-6">
          {tab === 'simulated' ? (
            <SimulatedData
              definition={definition}
              settings={settings}
              onSettingsChange={setSettings}
            />
          ) : (
            <DemoData definition={live} />
          )}
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Assumptions />
          <PowerCalculator plan={definition.plan} />
        </div>
      </div>
    </>
  );
}
