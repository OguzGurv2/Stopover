import {
  formatCount,
  formatPercent,
  type ExperimentAnalysis,
  type Funnel,
} from '@stopover/experimentation';
import { cx } from '@stopover/ui';
import {
  ArmKey,
  Panel,
  seriesFill,
  tableClass,
  TableView,
  tdClass,
  thClass,
  type DataSource,
} from '../components/parts';

const STEPS: { key: keyof Funnel; label: string }[] = [
  { key: 'exposed', label: 'Saw the cards' },
  { key: 'searched', label: 'Searched again' },
  { key: 'viewed', label: 'Opened a stay' },
  { key: 'reserved', label: 'Reserved' },
  { key: 'cancelled', label: 'Cancelled a reservation' },
];

/**
 * Participant-level funnel after the first exposure, each step as a share of exposed
 * participants. Steps count whoever did that thing after exposure; a guest may open a stay from
 * the first results without searching again, so steps are not forced to nest.
 */
export function FunnelPanel({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const share = (funnel: Funnel, key: keyof Funnel) =>
    funnel.exposed > 0 ? funnel[key] / funnel.exposed : 0;
  return (
    <Panel
      title="Funnel after exposure"
      source={source}
      description="Share of exposed participants who did each thing at least once after first seeing the cards. Steps do not have to happen in order."
    >
      <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {analysis.variants.map((v, index) => (
          <ArmKey key={v.variant.key} variant={v} index={index} />
        ))}
      </div>
      <ul aria-hidden="true" className="space-y-3">
        {STEPS.map((step) => (
          <li
            key={step.key}
            className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-center"
          >
            <span className="text-sm text-ink">{step.label}</span>
            <span className="space-y-1">
              {analysis.variants.map((v, index) => {
                const value = share(v.funnel, step.key);
                return (
                  <span key={v.variant.key} className="flex items-center gap-2">
                    <span className="relative h-2.5 flex-1">
                      <span
                        className={cx(
                          'absolute inset-y-0 left-0 rounded-r-[4px]',
                          seriesFill(index),
                        )}
                        style={{ width: `${Math.max(value * 100, value > 0 ? 0.6 : 0)}%` }}
                      />
                    </span>
                    <span className="w-14 text-right text-xs text-ink tabular">
                      {formatPercent(value, 1)}
                    </span>
                  </span>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
      <TableView>
        <table className={tableClass}>
          <caption className="sr-only">Participants reaching each step, per variant</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Step
              </th>
              {analysis.variants.map((v) => (
                <th key={v.variant.key} scope="col" className={`${thClass} text-right`}>
                  {v.letter}, {v.variant.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {STEPS.map((step) => (
              <tr key={step.key}>
                <th scope="row" className={`${tdClass} font-normal`}>
                  {step.label}
                </th>
                {analysis.variants.map((v) => (
                  <td key={v.variant.key} className={`${tdClass} text-right`}>
                    {formatCount(v.funnel[step.key])} ({formatPercent(share(v.funnel, step.key), 1)}
                    )
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </Panel>
  );
}
