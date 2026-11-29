import { Panel } from '../components/parts';

const ASSUMPTIONS: { term: string; detail: string }[] = [
  {
    term: 'Participant-level randomisation',
    detail:
      'The anonymous participant is assigned, so the participant is the unit of analysis: one trial each, converted or not. Counting events would treat one guest’s repeated actions as independent trials and overstate certainty.',
  },
  {
    term: 'Independence (SUTVA)',
    detail:
      'One guest’s design does not change another guest’s outcome. Shared inventory breaks this a little: a B guest who books the last room takes it from an A guest.',
  },
  {
    term: 'Fixed horizon',
    detail:
      'The sample size is set before the start and the result is read once, when every arm reaches it. Reading it repeatedly and stopping at the first p < 0.05 inflates false positives (see the chart above). Sequential tests that allow early looks are future work.',
  },
  {
    term: 'Normal approximation',
    detail:
      'The z-test treats the difference of rates as normally distributed. That holds when every arm expects at least 10 conversions and 10 non-conversions; below that the dashboard withholds the verdict. Wilson and Newcombe intervals stay usable for small counts.',
  },
  {
    term: 'Novelty and learning',
    detail:
      'A new card can do well because it is new, or badly because it is unfamiliar. A two-week run on the same returning guests cannot separate that from a lasting effect.',
  },
  {
    term: 'Multiple metrics',
    detail:
      'Only the primary metric decides. The secondary metric and guardrail get uncorrected p-values; looking at many metrics and reporting the one that moved is how false findings are made.',
  },
  {
    term: 'Browser assignment on a static page',
    detail:
      'The page is pre-rendered with the standard cards and assignment happens in the browser, so a B guest briefly sees A before B appears. The exposure is logged only once B is on screen; a server or edge assignment would avoid the flash.',
  },
  {
    term: 'Significance is not proof',
    detail:
      'A small p-value says the data would be unusual if the designs performed the same. It does not prove the card caused the difference, and it means nothing if any assumption above is broken.',
  },
];

export function Assumptions() {
  return (
    <Panel
      title="Assumptions behind the numbers"
      description="What has to be true for the analysis to mean what it says. Each is also recorded in ADR 0003."
    >
      <dl className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {ASSUMPTIONS.map((item) => (
          <div key={item.term}>
            <dt className="font-semibold text-ink">{item.term}</dt>
            <dd className="mt-0.5 text-sm text-slate">{item.detail}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
