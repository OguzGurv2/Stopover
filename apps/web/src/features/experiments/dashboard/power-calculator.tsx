'use client';

import type { ExperimentPlan } from '@stopover/contracts';
import {
  formatCount,
  formatPercent,
  formatPoints,
  requiredSampleSize,
} from '@stopover/experimentation';
import { SelectField } from '@stopover/ui';
import { useState } from 'react';
import { Panel, tableClass, tdClass, thClass } from '../components/parts';

const BASELINES = [0.02, 0.03, 0.04, 0.05, 0.08, 0.1];
const RELATIVE_LIFTS = [0.05, 0.1, 0.15, 0.2, 0.3];

/**
 * What a smaller effect costs. Sample size per arm for a 50/50 test, from the same formula the
 * plan uses, for a grid of relative lifts at a chosen baseline, α and power.
 */
export function PowerCalculator({ plan }: { plan: ExperimentPlan }) {
  const [baseline, setBaseline] = useState(plan.baselineRate);
  const [alpha, setAlpha] = useState(plan.alpha);
  const [power, setPower] = useState(plan.power);
  const planRelative = plan.minimumDetectableEffect / plan.baselineRate;

  return (
    <Panel
      title="What a smaller effect costs"
      description="Participants needed per arm for a 50/50 test, by the smallest lift it should reliably detect. The search-card plan is the highlighted row."
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField
          label="Baseline rate"
          value={String(baseline)}
          options={BASELINES.map((b) => ({ value: String(b), label: formatPercent(b, 0) }))}
          onChange={(event) => setBaseline(Number(event.target.value))}
        />
        <SelectField
          label="α, two-sided"
          value={String(alpha)}
          options={[0.01, 0.05, 0.1].map((a) => ({ value: String(a), label: String(a) }))}
          onChange={(event) => setAlpha(Number(event.target.value))}
        />
        <SelectField
          label="Power"
          value={String(power)}
          options={[0.8, 0.9].map((p) => ({ value: String(p), label: formatPercent(p, 0) }))}
          onChange={(event) => setPower(Number(event.target.value))}
        />
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className={tableClass}>
          <caption className="sr-only">
            Required participants per arm by minimum detectable lift
          </caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Relative lift
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Absolute
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Per arm
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {RELATIVE_LIFTS.map((lift) => {
              const mde = baseline * lift;
              const size = requiredSampleSize({
                baselineRate: baseline,
                minimumDetectableEffect: mde,
                alpha,
                power,
              });
              const isPlan =
                Math.abs(lift - planRelative) < 1e-9 &&
                baseline === plan.baselineRate &&
                alpha === plan.alpha &&
                power === plan.power;
              return (
                <tr key={lift} className={isPlan ? 'bg-canal-tint' : undefined}>
                  <th scope="row" className={`${tdClass} font-normal`}>
                    {formatPercent(lift, 0, { sign: true })}
                    {isPlan ? (
                      <span className="ml-2 text-xs font-medium text-canal">Search-card plan</span>
                    ) : null}
                  </th>
                  <td className={`${tdClass} text-right`}>{formatPoints(mde)}</td>
                  <td className={`${tdClass} text-right font-semibold`}>
                    {formatCount(size.control)}
                  </td>
                  <td className={`${tdClass} text-right`}>{formatCount(size.total)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-slate">
        Halving the effect roughly quadruples the sample: the required n grows with 1 / effect².
      </p>
    </Panel>
  );
}
