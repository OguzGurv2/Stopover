import { METRICS, type ExperimentAnalysis, type GuardrailStatus } from '@stopover/experimentation';
import { Badge, IconAlert, IconCheck, IconInfo, type Tone } from '@stopover/ui';
import type { ReactNode } from 'react';
import { percent, points, pointsInterval, pValue } from '../copy';
import { Panel, tableClass, tdClass, thClass, type DataSource } from '../components/parts';

const GUARDRAIL_BADGE: Record<GuardrailStatus, { tone: Tone; label: string; icon: ReactNode }> = {
  breached: { tone: 'critical', label: 'Breached', icon: <IconAlert size={14} /> },
  worse: { tone: 'caution', label: 'Higher than control', icon: <IconAlert size={14} /> },
  inconclusive: { tone: 'neutral', label: 'Inconclusive', icon: <IconInfo size={14} /> },
  'within-tolerance': {
    tone: 'positive',
    label: 'Within tolerance',
    icon: <IconCheck size={14} />,
  },
};

/** Secondary metric and guardrail, side by side with their rates, differences and tests. */
export function OtherMetrics({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const rows = analysis.comparisons.filter((c) => c.role !== 'primary');
  if (rows.length === 0) return null;
  const confidence = Math.round(analysis.plan.confidence * 100);
  return (
    <Panel
      title="Secondary metric and guardrail"
      source={source}
      description="Reported to understand the result, not to decide it. Their p-values are not corrected for multiple comparisons."
    >
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <caption className="sr-only">Secondary and guardrail metrics per variant</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Metric
              </th>
              {analysis.variants.map((v) => (
                <th key={v.variant.key} scope="col" className={`${thClass} text-right`}>
                  {v.letter}
                </th>
              ))}
              <th scope="col" className={`${thClass} text-right`}>
                B − A, {confidence}% interval
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Test
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const definition = METRICS[row.metric];
              return (
                <tr key={`${row.role}-${row.metric}`}>
                  <th scope="row" className={`${tdClass} font-normal`}>
                    <span className="block font-medium text-ink">{definition.label}</span>
                    <span className="block text-xs text-slate">
                      {row.role === 'guardrail' ? 'Guardrail, lower is better' : 'Secondary'}
                    </span>
                  </th>
                  {analysis.variants.map((v) => {
                    const m = v.metrics[row.metric];
                    return (
                      <td key={v.variant.key} className={`${tdClass} text-right`}>
                        <span className="block">{percent(m.rate, 1)}</span>
                        <span className="block text-xs text-slate">
                          {m.successes} of {m.trials}
                        </span>
                      </td>
                    );
                  })}
                  <td className={`${tdClass} text-right`}>
                    <span className="block">{points(row.difference, 1)}</span>
                    <span className="block text-xs whitespace-nowrap text-slate">
                      {pointsInterval(row.differenceInterval, 1)}
                    </span>
                  </td>
                  <td className={`${tdClass} text-right whitespace-nowrap`}>
                    {row.test.defined ? pValue(row.test.value.pValue) : 'Not defined'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows
        .filter((row) => row.guardrail)
        .map((row) => {
          const guardrail = row.guardrail!;
          const badge = guardrail.status.defined ? GUARDRAIL_BADGE[guardrail.status.value] : null;
          return (
            <div
              key={`guardrail-${row.metric}`}
              className="mt-4 flex flex-wrap items-start gap-x-3 gap-y-2"
            >
              {badge ? (
                <Badge tone={badge.tone}>
                  {badge.icon} {badge.label}
                </Badge>
              ) : (
                <Badge>
                  <IconInfo size={14} /> Not assessable
                </Badge>
              )}
              <p className="min-w-0 flex-1 text-sm text-ink">
                {METRICS[row.metric].label}: {guardrail.message}{' '}
                <span className="text-slate">
                  Its denominator is who reserved, which the design itself can change, so this is a
                  warning signal rather than a randomised estimate.
                </span>
              </p>
            </div>
          );
        })}
    </Panel>
  );
}
