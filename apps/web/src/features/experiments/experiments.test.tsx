import type { ExperimentDefinition, ProductEvent } from '@stopover/contracts';
import {
  analyseExperiment,
  hashedUuid,
  SEARCH_CARD_EXPERIMENT,
  type ExperimentAnalysis,
} from '@stopover/experimentation';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resultSentences } from './copy';
import { AnalysisReport } from './report/analysis-report';
import { DEFAULT_SETTINGS, runSimulation } from './simulation/settings';

const small: ExperimentDefinition = {
  ...SEARCH_CARD_EXPERIMENT,
  plan: { ...SEARCH_CARD_EXPERIMENT.plan, sampleSizePerVariant: 400 },
};

let n = 0;
/** `count` participants in a variant, of whom `reserved` reserve. */
function cohort(variantKey: string, count: number, reserved: number): ProductEvent[] {
  const events: ProductEvent[] = [];
  for (let i = 0; i < count; i++) {
    const participantId = hashedUuid(`report-${n++}`);
    const at = (s: number) => new Date(Date.parse('2026-12-01T10:00:00Z') + s * 1000).toISOString();
    const base = { participantId, source: 'simulated' as const };
    events.push({
      ...base,
      eventId: hashedUuid(`e-${n++}`),
      occurredAt: at(i),
      type: 'experiment_exposure',
      properties: {
        experimentKey: SEARCH_CARD_EXPERIMENT.key,
        variantKey,
        surface: 'search-results',
      },
    });
    if (i < reserved) {
      events.push({
        ...base,
        eventId: hashedUuid(`e-${n++}`),
        occurredAt: at(i + 30),
        type: 'reservation_created',
        properties: {
          reservationId: hashedUuid(`r-${n++}`),
          accommodationId: 'lis-003',
          roomTypeId: 'lis-003-r1',
          nightCount: 2,
          totalCents: 30_000,
        },
      });
    }
  }
  return events;
}

function analysis(a: [number, number], b: [number, number]): ExperimentAnalysis {
  return analyseExperiment(
    small,
    [...cohort('standard', a[0], a[1]), ...cohort('total-first', b[0], b[1])],
    { source: 'simulated' },
  );
}

describe('resultSentences', () => {
  it('a decision-ready significant result is evidence under assumptions, never proof', () => {
    // statsmodels proportions_ztest([70, 40], [400, 400]): z = 3.080, p = 0.00207.
    const [observed, meaning] = resultSentences(analysis([400, 40], [400, 70]));
    expect(observed).toMatch(
      /^B reserved at 17\.50% against 10\.00% for A: a difference of \+7\.50 pp \(95% interval .+\), p = 0\.0021\.$/,
    );
    expect(meaning).toContain('Statistically significant at α = 0.05');
    expect(meaning).toContain('It is an estimate, not proof');
  });

  it('a decision-ready non-significant result is not evidence of no difference', () => {
    const [, meaning] = resultSentences(analysis([400, 40], [400, 44]));
    expect(meaning).toMatch(/^Not statistically significant/);
    expect(meaning).toContain('not evidence that the two designs perform the same');
  });

  it('a significant result before the planned sample is "not a finding"', () => {
    const result = analysis([200, 10], [200, 40]);
    expect(result.readiness.decisionReady).toBe(false);
    expect(resultSentences(result)[1]).toMatch(
      /^The p-value is below 0\.05, but the result is not decision-ready, so it is not a finding\./,
    );
  });

  it('with no conversions says no test is possible, and why', () => {
    expect(resultSentences(analysis([400, 0], [400, 0]))).toEqual([
      'B reserved at 0.00% against 0.00% for A: a difference of 0.00 pp (95% interval −0.95 pp to +0.95 pp). No test is possible: no participant converted in either arm.',
    ]);
  });
});

describe('AnalysisReport', () => {
  it('labels every panel with its data source and shows the verdict first', () => {
    render(<AnalysisReport analysis={analysis([400, 40], [400, 70])} source="simulated" />);
    const verdict = screen.getByRole('heading', { name: 'Decision-ready' });
    expect(verdict).toBeInTheDocument();
    for (const title of [
      'Primary metric: reservation conversion',
      'Sample',
      'Funnel after exposure',
      'Secondary metric and guardrail',
      'Where every event went',
    ]) {
      const panel = screen.getByRole('region', { name: title });
      expect(within(panel).getByText('Simulated')).toBeInTheDocument();
    }
  });

  it('shows only the verdict and the event accounting before anyone is exposed', () => {
    render(
      <AnalysisReport
        analysis={analyseExperiment(small, [], { source: 'demo-interaction' })}
        source="demo"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Not decision-ready' })).toBeInTheDocument();
    expect(screen.getByText('No exposed participants yet')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Funnel after exposure' })).toBeNull();
    expect(
      within(screen.getByRole('region', { name: 'Where every event went' })).getByText(
        'Your demo data',
      ),
    ).toBeInTheDocument();
  });
});

describe('runSimulation defaults', () => {
  it('match the plan: A near the 4 % baseline, B near baseline plus the MDE, both arms at the planned size', () => {
    const run = runSimulation(SEARCH_CARD_EXPERIMENT, DEFAULT_SETTINGS);
    const [a, b] = run.analysis.variants;
    expect(run.result.truth.impliedConversion.standard).toBeCloseTo(0.0402, 4);
    expect(run.result.truth.impliedConversion['total-first']).toBeCloseTo(0.04836, 4);
    expect(a!.participants).toBeGreaterThanOrEqual(10_317);
    expect(b!.participants).toBeGreaterThanOrEqual(10_317);
    expect(run.analysis.srm).toMatchObject({ checked: true, mismatch: false });
  });
});
