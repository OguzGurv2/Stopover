import {
  accountedFor,
  formatCount,
  type EventAccounting,
  type ExperimentAnalysis,
} from '@stopover/experimentation';
import { Panel, tableClass, tdClass, thClass, type DataSource } from '../components/parts';

type Bucket = Exclude<keyof EventAccounting, 'received'>;

/** Every bucket an event can land in, in the order the analysis applies its rules. */
const BUCKETS: { key: Bucket; label: string; meaning: string }[] = [
  { key: 'used', label: 'Counted', meaning: 'First exposures and the behaviour after them.' },
  { key: 'malformed', label: 'Malformed', meaning: 'Failed the event schema.' },
  {
    key: 'duplicates',
    label: 'Duplicate deliveries',
    meaning: 'An event id seen before; counted once.',
  },
  {
    key: 'otherSource',
    label: 'Other source',
    meaning: 'Simulated, demo and API events are never mixed.',
  },
  {
    key: 'beforeStart',
    label: 'Before the run started',
    meaning: 'From an earlier run of the experiment.',
  },
  { key: 'afterStop', label: 'After the stop', meaning: 'The variant was no longer served.' },
  {
    key: 'otherExperiment',
    label: 'Other experiments',
    meaning: 'Exposures to a different experiment.',
  },
  {
    key: 'unknownVariant',
    label: 'Unknown variant',
    meaning: 'Exposure to a variant this experiment does not define.',
  },
  {
    key: 'inconsistent',
    label: 'Seen in two variants',
    meaning: 'Every event of a participant exposed to more than one variant.',
  },
  {
    key: 'repeatedExposures',
    label: 'Repeated exposures',
    meaning: 'Later renders for a participant already counted.',
  },
  {
    key: 'withoutExposure',
    label: 'No exposure',
    meaning:
      'Behaviour of participants never exposed (outside the allocation, or the exposure was lost).',
  },
  {
    key: 'beforeExposure',
    label: 'Before first exposure',
    meaning:
      'The variant could not have influenced it, such as the search that rendered the results.',
  },
  {
    key: 'unmatchedCancellations',
    label: 'Unmatched cancellations',
    meaning: 'Cancelled a reservation that did not count.',
  },
];

/** Where every event went. Nothing is dropped silently: the rows add up to what was received. */
export function Accounting({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const { accounting } = analysis;
  const total = accountedFor(accounting);
  return (
    <Panel
      title="Where every event went"
      source={source}
      description={`${formatCount(accounting.received)} events received; the rows below add up to ${formatCount(total)}. Exclusions are counted, never dropped silently.`}
    >
      <div className="overflow-x-auto">
        <table className={tableClass}>
          <caption className="sr-only">Events by how the analysis used them</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Bucket
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Events
              </th>
              <th scope="col" className={thClass}>
                Meaning
              </th>
            </tr>
          </thead>
          <tbody>
            {BUCKETS.map((bucket) => {
              const count = accounting[bucket.key];
              return (
                <tr key={bucket.key} className={count === 0 ? 'text-slate' : undefined}>
                  <th
                    scope="row"
                    className={`${tdClass} font-medium ${count === 0 ? 'text-slate' : ''}`}
                  >
                    {bucket.label}
                  </th>
                  <td
                    className={`${tdClass} text-right ${count === 0 ? 'text-slate' : 'font-semibold'}`}
                  >
                    {formatCount(count)}
                  </td>
                  <td className={`${tdClass} font-sans text-slate`}>{bucket.meaning}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
