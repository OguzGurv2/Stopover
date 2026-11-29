import { formatCount, formatPValue, type ExperimentAnalysis } from '@stopover/experimentation';
import { Badge, cx, IconAlert, IconCheck, IconInfo } from '@stopover/ui';
import { ArmKey, Panel, seriesFill, type DataSource } from '../components/parts';

/** Planned versus actual participants per arm, and the sample ratio check. */
export function SampleCheck({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const { srm, plan } = analysis;
  const weightTotal = analysis.variants.reduce((s, v) => s + v.variant.weightBps, 0) || 1;
  return (
    <Panel
      title="Sample"
      source={source}
      description="Fixed horizon: every variant must reach its planned sample before the result counts. The split must match the configured weights."
    >
      <ul className="space-y-3">
        {analysis.variants.map((v, index) => {
          const share = v.planned > 0 ? Math.min(1, v.participants / v.planned) : 0;
          return (
            <li
              key={v.variant.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[10rem_minmax(0,1fr)_11rem]"
            >
              <ArmKey variant={v} index={index} className="text-sm" />
              <span className="text-right text-sm text-ink tabular sm:order-last">
                <span className="font-semibold">{formatCount(v.participants)}</span>
                <span className="text-slate"> of {formatCount(v.planned)}</span>
              </span>
              <span
                aria-hidden="true"
                className="col-span-2 h-2 overflow-hidden rounded-full bg-mist ring-1 ring-rule sm:col-span-1"
              >
                <span
                  className={cx('block h-full rounded-full', seriesFill(index))}
                  style={{ width: `${share * 100}%` }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-slate">
        {formatCount(plan.observedTotal)} of {formatCount(plan.plannedTotal)} planned participants (
        {Math.floor(plan.progress * 100)}%).
      </p>

      <div className="mt-5 border-t border-rule pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h4 className="text-base font-semibold text-ink">Sample ratio check</h4>
          {!srm.checked ? (
            <Badge tone="neutral">
              <IconInfo size={14} /> Not checked yet
            </Badge>
          ) : srm.mismatch ? (
            <Badge tone="critical">
              <IconAlert size={14} /> Mismatch
            </Badge>
          ) : (
            <Badge tone="positive">
              <IconCheck size={14} /> Split as configured
            </Badge>
          )}
        </div>
        {srm.checked ? (
          <>
            <p className="mt-2 text-sm text-ink">
              Observed{' '}
              {srm.arms
                .map((a) => {
                  const v = analysis.variants.find((x) => x.variant.key === a.variantKey);
                  return `${v?.letter ?? a.variantKey} ${(a.observedShare * 100).toFixed(1)}%`;
                })
                .join(', ')}
              ; configured{' '}
              {analysis.variants
                .filter((v) => v.variant.weightBps > 0)
                .map(
                  (v) => `${v.letter} ${((v.variant.weightBps / weightTotal) * 100).toFixed(0)}%`,
                )
                .join(', ')}
              . χ² = {srm.chiSquare.toFixed(2)} with {srm.degreesOfFreedom} degree
              {srm.degreesOfFreedom === 1 ? '' : 's'} of freedom, p = {formatPValue(srm.pValue)}.
              Flagged below p = 0.001.
            </p>
            <div aria-hidden="true" className="relative mt-3 flex h-2 gap-0.5">
              {srm.arms.map((a) => {
                const index = analysis.variants.findIndex((x) => x.variant.key === a.variantKey);
                return (
                  <span
                    key={a.variantKey}
                    className={cx('h-full rounded-full', seriesFill(index))}
                    style={{ width: `${a.observedShare * 100}%` }}
                  />
                );
              })}
              {srm.arms.slice(0, -1).map((a, i) => {
                const left = srm.arms.slice(0, i + 1).reduce((s, x) => s + x.expectedShare, 0);
                return (
                  <span
                    key={`expected-${a.variantKey}`}
                    className="absolute -top-1.5 h-5 w-0.5 bg-ink"
                    style={{ left: `${left * 100}%` }}
                  />
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-slate">The black tick marks the configured split.</p>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate">
            The check needs more participants: {srm.reason}.
          </p>
        )}
      </div>
    </Panel>
  );
}
