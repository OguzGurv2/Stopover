'use client';

import type { ExperimentDefinition } from '@stopover/contracts';
import { formatCount, formatPercent } from '@stopover/experimentation';
import { cx } from '@stopover/ui';
import { PeekingChart } from '../charts/peeking-chart';
import { Panel } from '../components/parts';
import { AnalysisReport } from '../report/analysis-report';
import type { SimulatorSettings } from '../simulation/settings';
import { SimulatorControls } from '../simulation/simulator-controls';
import {
  PEEKING_LOOKS,
  PEEKING_RUNS,
  usePeekingRate,
  useSimulation,
} from '../simulation/use-simulation';

export function SimulatedData({
  definition,
  settings,
  onSettingsChange,
}: {
  definition: ExperimentDefinition;
  settings: SimulatorSettings;
  onSettingsChange: (next: SimulatorSettings) => void;
}) {
  const { run, updating } = useSimulation(definition, settings);
  const peeking = usePeekingRate(definition);
  const { truth } = run.result;
  const s = run.settings;
  const injected = [
    s.lostTreatmentExposuresPct > 0 ? `${s.lostTreatmentExposuresPct}% of B exposures lost` : null,
    s.duplicatePct > 0 ? `${s.duplicatePct}% of events delivered twice` : null,
    s.crossoverPct > 0 ? `${s.crossoverPct}% shown both designs` : null,
  ].filter(Boolean);

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <SimulatorControls settings={settings} onChange={onSettingsChange} />
      </div>

      <div className="min-w-0 space-y-5" aria-busy={updating}>
        <div
          className="rounded-panel border border-rule bg-mist px-4 py-3 text-sm text-ink"
          role="status"
        >
          <p>
            <span className="font-semibold">Simulated run</span>: seed {s.seed},{' '}
            {formatCount(truth.visitors)} visitors over 14 days, {s.allocationPct}% allocated,{' '}
            {100 - s.treatmentSharePct}/{s.treatmentSharePct} split.{' '}
            {injected.length > 0
              ? `Injected: ${injected.join(', ')}.`
              : 'No data problems injected.'}{' '}
            {formatCount(run.result.events.length)} synthetic events.
          </p>
          <p className="mt-1 text-slate">
            True reservation rates set by the controls: A{' '}
            {formatPercent(truth.impliedConversion.standard ?? 0, 2)}, B{' '}
            {formatPercent(truth.impliedConversion['total-first'] ?? 0, 2)}. The analysis below does
            not know them; it only sees the events.
            {updating ? <span className="ml-1 font-medium text-ink">Updating…</span> : null}
          </p>
        </div>

        <div className={cx('transition-opacity', updating && 'opacity-60')}>
          <AnalysisReport
            analysis={run.analysis}
            source="simulated"
            afterSample={
              <Panel
                title="Why peeking misleads"
                source="simulated"
                description="The p-value of this run after each 2.5% of its participants. A p-value is only calibrated for one look at the planned sample."
              >
                <PeekingChart view={run.looks} alpha={definition.plan.alpha} />
                <div className="mt-4 max-w-[72ch] space-y-2 text-sm text-ink">
                  <p>
                    This is one run. With a real difference the line drifts down; with none (set B
                    equal to A) it still wanders, and dips into the shaded region more often than
                    the 5% the test promises.
                  </p>
                  <p>
                    {peeking
                      ? `Across ${PEEKING_RUNS} simulated A/A runs at the planned sample (${formatCount(definition.plan.sampleSizePerVariant * 2)} participants, both arms at ${formatPercent(definition.plan.baselineRate, 0)}, so no true difference), checking ${PEEKING_LOOKS} times and stopping at the first p < ${definition.plan.alpha} declared a winner in ${formatPercent(peeking.anyLook, 0)} of runs. Checking once, at the planned sample, did so in ${formatPercent(peeking.finalLook, 1)}.`
                      : `Computing ${PEEKING_RUNS} A/A runs to show the false-positive rate of peeking…`}
                  </p>
                </div>
              </Panel>
            }
          />
        </div>
      </div>
    </div>
  );
}
