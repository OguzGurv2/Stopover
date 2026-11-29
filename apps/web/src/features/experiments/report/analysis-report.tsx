import type { ExperimentAnalysis } from '@stopover/experimentation';
import { InlineMessage } from '@stopover/ui';
import type { ReactNode } from 'react';
import type { DataSource } from '../components/parts';
import { Accounting } from './accounting';
import { FunnelPanel } from './funnel';
import { OtherMetrics } from './other-metrics';
import { PrimaryMetric } from './primary-metric';
import { SampleCheck } from './sample-check';
import { Verdict } from './verdict';

/** One analysis, rendered the same way whichever source it came from. */
export function AnalysisReport({
  analysis,
  source,
  afterSample,
}: {
  analysis: ExperimentAnalysis;
  source: DataSource;
  /** Extra panel after the sample check (the simulated tab's peeking view). */
  afterSample?: ReactNode;
}) {
  if (analysis.plan.observedTotal === 0) {
    return (
      <div className="space-y-5">
        <Verdict analysis={analysis} source={source} />
        <InlineMessage tone="info" title="No exposed participants yet">
          Rates, intervals, the funnel and the sample checks appear once at least one participant
          has seen the cards. Until then every event is accounted for below.
        </InlineMessage>
        <Accounting analysis={analysis} source={source} />
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <Verdict analysis={analysis} source={source} />
      <PrimaryMetric analysis={analysis} source={source} />
      <SampleCheck analysis={analysis} source={source} />
      {afterSample}
      <FunnelPanel analysis={analysis} source={source} />
      <OtherMetrics analysis={analysis} source={source} />
      <Accounting analysis={analysis} source={source} />
    </div>
  );
}
