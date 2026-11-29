import { ServiceError, type ExperimentDefinition, type ProductEvent } from '@stopover/contracts';
import { exposureEventId, SEARCH_CARD_EXPERIMENT } from '@stopover/experimentation';
import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakePlatform } from '../../test/fake-platform';
import { resetSentExposures } from './feature-flags';
import { PARTICIPANT_STORAGE_KEY, resetParticipantIdCache } from './participant';
import { PlatformProvider, useFeatureFlag } from './index';

// Variant bucket 5 951 for this id (see packages/experimentation assignment tests): B.
const B_PARTICIPANT = '0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';

function Probe() {
  const flag = useFeatureFlag('search-card');
  const { ready, logExposure } = flag;
  useEffect(() => {
    if (ready) logExposure('search-results');
  }, [ready, logExposure]);
  return (
    <p>
      {flag.ready ? 'ready' : 'pending'}:{flag.value}
    </p>
  );
}

function setup(definitions: ExperimentDefinition[] | Error) {
  const tracked: ProductEvent[] = [];
  const listExperiments = vi.fn(() =>
    definitions instanceof Error ? Promise.reject(definitions) : Promise.resolve(definitions),
  );
  const platform = fakePlatform({
    experiments: { listExperiments },
    events: {
      track: vi.fn((events: readonly ProductEvent[]) => {
        tracked.push(...events);
        return Promise.resolve({ accepted: events.length, duplicates: 0 });
      }),
    },
  });
  return { platform, tracked, listExperiments };
}

describe('useFeatureFlag', () => {
  beforeEach(() => {
    resetParticipantIdCache();
    resetSentExposures();
    localStorage.setItem(PARTICIPANT_STORAGE_KEY, B_PARTICIPANT);
  });

  it('serves the control until the assignment is known, then the variant, and logs one exposure', async () => {
    const { platform, tracked, listExperiments } = setup([SEARCH_CARD_EXPERIMENT]);
    const view = render(
      <PlatformProvider platform={platform}>
        <Probe />
      </PlatformProvider>,
    );
    expect(screen.getByText('pending:standard')).toBeInTheDocument();
    await screen.findByText('ready:total-first');
    view.rerender(
      <PlatformProvider platform={platform}>
        <Probe />
      </PlatformProvider>,
    );
    await waitFor(() => expect(tracked).toHaveLength(1));
    expect(tracked[0]).toMatchObject({
      type: 'experiment_exposure',
      eventId: exposureEventId(
        B_PARTICIPANT,
        SEARCH_CARD_EXPERIMENT.key,
        'total-first',
        SEARCH_CARD_EXPERIMENT.startedAt,
      ),
      participantId: B_PARTICIPANT,
      source: 'demo-interaction',
      properties: {
        experimentKey: 'search-card-design',
        variantKey: 'total-first',
        surface: 'search-results',
      },
    });
    expect(listExperiments).toHaveBeenCalledTimes(1);
  });

  it('serves the control and logs nothing when the experiment is stopped', async () => {
    const { platform, tracked } = setup([{ ...SEARCH_CARD_EXPERIMENT, status: 'stopped' }]);
    render(
      <PlatformProvider platform={platform}>
        <Probe />
      </PlatformProvider>,
    );
    await screen.findByText('ready:standard');
    await act(() => Promise.resolve());
    expect(tracked).toEqual([]);
  });

  it('fails safe to the control when experiments cannot be loaded', async () => {
    const { platform, tracked, listExperiments } = setup(
      new ServiceError('UNAVAILABLE', 'offline'),
    );
    render(
      <PlatformProvider platform={platform}>
        <Probe />
      </PlatformProvider>,
    );
    await waitFor(() => expect(listExperiments).toHaveBeenCalled());
    await act(() => Promise.resolve());
    expect(screen.getByText('pending:standard')).toBeInTheDocument();
    expect(tracked).toEqual([]);
  });
});
