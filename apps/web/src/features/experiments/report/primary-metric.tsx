import {
  formatCount,
  formatPoints,
  METRICS,
  type ExperimentAnalysis,
} from '@stopover/experimentation';
import {
  percent,
  percentInterval,
  points,
  pointsInterval,
  primaryComparison,
  pValue,
  relative,
  relativeInterval,
} from '../copy';
import { IntervalChart, niceScale, type IntervalRow } from '../charts/interval-chart';
import {
  ArmKey,
  Panel,
  seriesFill,
  tableClass,
  tdClass,
  thClass,
  type DataSource,
} from '../components/parts';

/** Primary metric: per-arm table, rates with intervals, and the difference against the MDE. */
export function PrimaryMetric({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const comparison = primaryComparison(analysis);
  const metric = comparison?.metric ?? 'reservation-conversion';
  const definition = METRICS[metric];
  const confidence = Math.round(analysis.plan.confidence * 100);

  const rateRows: IntervalRow[] = analysis.variants.map((v, index) => {
    const m = v.metrics[metric];
    return {
      key: v.variant.key,
      label: <ArmKey variant={v} index={index} short />,
      markClass: seriesFill(index),
      point: m.rate.defined ? m.rate.value : null,
      lower: m.interval.defined ? m.interval.value.lower : null,
      upper: m.interval.defined ? m.interval.value.upper : null,
      valueText: percent(m.rate),
    };
  });
  // A dot plot encodes position, not length, so the axis is zoomed to the intervals.
  const bounds = rateRows.flatMap((r) => [r.lower, r.upper]).filter((v): v is number => v !== null);
  const low = bounds.length ? Math.min(...bounds) : 0;
  const high = bounds.length ? Math.max(...bounds) : analysis.plan.baselineRate * 2;
  const pad = Math.max((high - low) * 0.2, 0.002);
  const rateScale = niceScale(Math.max(0, low - pad), Math.min(1, high + pad), 5);

  const mde = analysis.plan.minimumDetectableEffect;
  const diff = comparison?.differenceInterval;
  const bound = Math.max(
    mde * 1.4,
    diff?.defined ? Math.max(Math.abs(diff.value.lower), Math.abs(diff.value.upper)) * 1.1 : 0,
  );
  const diffScale = niceScale(-bound, bound, 6);
  const diffRow: IntervalRow | null = comparison
    ? {
        key: 'difference',
        label: (
          <span className="text-ink">
            <span className="font-semibold">B − A</span>
          </span>
        ),
        markClass: 'bg-ink',
        point: comparison.difference.defined ? comparison.difference.value : null,
        lower: diff?.defined ? diff.value.lower : null,
        upper: diff?.defined ? diff.value.upper : null,
        valueText: points(comparison.difference),
      }
    : null;

  return (
    <Panel
      title={`Primary metric: ${definition.label.toLowerCase()}`}
      source={source}
      description={definition.description}
    >
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <caption className="sr-only">
            {definition.label} per variant, with {confidence}% Wilson intervals
          </caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Variant
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Participants
              </th>
              <th scope="col" className={`${thClass} hidden text-right sm:table-cell`}>
                Planned
              </th>
              <th scope="col" className={`${thClass} hidden text-right sm:table-cell`}>
                Converted
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Rate
              </th>
              <th scope="col" className={`${thClass} hidden text-right sm:table-cell`}>
                {confidence}% interval
              </th>
            </tr>
          </thead>
          <tbody>
            {analysis.variants.map((v, index) => {
              const m = v.metrics[metric];
              return (
                <tr key={v.variant.key}>
                  <th scope="row" className={`${tdClass} font-normal whitespace-nowrap`}>
                    <ArmKey variant={v} index={index} />
                  </th>
                  <td className={`${tdClass} text-right`}>
                    <span className="block">{formatCount(m.trials)}</span>
                    <span className="block text-xs text-slate sm:hidden">
                      {formatCount(m.successes)} converted
                    </span>
                  </td>
                  <td className={`${tdClass} hidden text-right text-slate sm:table-cell`}>
                    {formatCount(v.planned)}
                  </td>
                  <td className={`${tdClass} hidden text-right sm:table-cell`}>
                    {formatCount(m.successes)}
                  </td>
                  <td className={`${tdClass} text-right`}>
                    <span className="block font-semibold">
                      {m.rate.defined ? percent(m.rate) : 'No participants'}
                    </span>
                    <span className="block text-xs whitespace-nowrap text-slate sm:hidden">
                      {percentInterval(m.interval)}
                    </span>
                  </td>
                  <td className={`${tdClass} hidden text-right whitespace-nowrap sm:table-cell`}>
                    {percentInterval(m.interval)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-6 space-y-6">
        <figure>
          <figcaption className="mb-2 text-sm font-medium text-ink">
            Rate per variant with its {confidence}% interval{' '}
            <span className="font-normal text-slate">(axis zoomed to the intervals)</span>
          </figcaption>
          <IntervalChart
            rows={rateRows}
            domain={rateScale.domain}
            ticks={rateScale.ticks}
            formatTick={(t) => `${Math.round(t * 10_000) / 100}%`}
          />
        </figure>
        {diffRow ? (
          <figure>
            <figcaption className="mb-2 text-sm font-medium text-ink">
              Difference B − A with its {confidence}% interval{' '}
              <span className="font-normal text-slate">
                (the dark line is no difference; MDE is the effect the plan is sized to detect)
              </span>
            </figcaption>
            <IntervalChart
              rows={[diffRow]}
              domain={diffScale.domain}
              ticks={diffScale.ticks}
              formatTick={(t) => (t === 0 ? '0' : formatPoints(t, 1))}
              references={[
                { value: 0, strong: true },
                { value: mde, label: 'MDE' },
              ]}
            />
          </figure>
        ) : null}
      </div>

      {comparison ? (
        <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-rule pt-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="text-slate">Absolute difference</dt>
            <dd className="mt-0.5 text-lg font-semibold text-ink">
              {points(comparison.difference)}
            </dd>
            <dd className="text-slate">
              {comparison.differenceInterval.defined
                ? `${pointsInterval(comparison.differenceInterval)} (Newcombe)`
                : comparison.differenceInterval.reason}
            </dd>
          </div>
          <div>
            <dt className="text-slate">Relative uplift</dt>
            <dd className="mt-0.5 text-lg font-semibold text-ink">
              {relative(comparison.relative)}
            </dd>
            <dd className="text-slate">
              {comparison.relative.defined
                ? comparison.relativeInterval.defined
                  ? `${relativeInterval(comparison.relativeInterval)} (log ratio)`
                  : `Interval not defined: ${comparison.relativeInterval.reason}`
                : `Not defined: ${comparison.relative.reason}`}
            </dd>
          </div>
          <div>
            <dt className="text-slate">Two-proportion z-test</dt>
            <dd className="mt-0.5 text-lg font-semibold text-ink">
              {comparison.test.defined ? pValue(comparison.test.value.pValue) : 'Not defined'}
            </dd>
            <dd className="text-slate">
              {comparison.test.defined
                ? `z = ${comparison.test.value.z.toFixed(2)}, two-sided, pooled`
                : comparison.test.reason}
            </dd>
          </div>
          <div>
            <dt className="text-slate">Power at this sample</dt>
            <dd className="mt-0.5 text-lg font-semibold text-ink">
              {analysis.plan.achievedPower.defined
                ? `${Math.round(analysis.plan.achievedPower.value * 100)}%`
                : 'Not defined'}
            </dd>
            <dd className="text-slate">
              {`To detect ${formatPoints(mde)}; planned ${Math.round(analysis.plan.power * 100)}%`}
            </dd>
          </div>
        </dl>
      ) : null}
    </Panel>
  );
}
