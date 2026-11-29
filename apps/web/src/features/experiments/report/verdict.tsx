import type { ExperimentAnalysis } from '@stopover/experimentation';
import { cx, IconAlert, IconCheck } from '@stopover/ui';
import { resultSentences } from '../copy';
import { SOURCE_LABEL, type DataSource } from '../components/parts';

/**
 * The decision-readiness verdict: the one thing on the page that must not be missed. A signal
 * plate in ink with a status stripe, then the reasons, then the result in words.
 */
export function Verdict({
  analysis,
  source,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
}) {
  const { decisionReady, reasons, warnings } = analysis.readiness;
  const Icon = decisionReady ? IconCheck : IconAlert;
  return (
    <section
      aria-labelledby={`verdict-${source}`}
      className="overflow-hidden rounded-panel border border-ink"
    >
      <div className="flex items-stretch bg-ink text-white">
        <span
          aria-hidden="true"
          className={cx(
            'w-2.5 shrink-0',
            decisionReady ? 'bg-positive-on-ink' : 'bg-caution-on-ink',
          )}
        />
        <div className="flex flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 sm:px-5">
          <h3 id={`verdict-${source}`} className="flex items-center gap-2.5">
            <Icon
              size={22}
              className={cx(
                'shrink-0',
                decisionReady ? 'text-positive-on-ink' : 'text-caution-on-ink',
              )}
            />
            <span className="display-tight text-3xl leading-none">
              {decisionReady ? 'Decision-ready' : 'Not decision-ready'}
            </span>
          </h3>
          <p className="text-sm text-white/85">
            {SOURCE_LABEL[source]}.{' '}
            {decisionReady
              ? 'Every condition of the fixed-horizon plan holds.'
              : `${reasons.length} condition${reasons.length === 1 ? '' : 's'} of the plan not met.`}
          </p>
        </div>
      </div>
      <div className="space-y-4 bg-paper px-4 py-4 sm:px-5">
        {reasons.length > 0 ? (
          <ul className="space-y-2">
            {reasons.map((reason) => (
              <li key={reason} className="flex gap-2.5 text-ink">
                <IconAlert size={18} className="mt-0.5 shrink-0 text-caution" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="max-w-[72ch] space-y-1.5 border-l-2 border-rule pl-3 text-base text-ink">
          {resultSentences(analysis).map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>
        {warnings.length > 0 ? (
          <ul className="space-y-1 text-sm text-slate">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
