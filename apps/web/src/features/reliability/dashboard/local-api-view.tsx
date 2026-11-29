'use client';

import type { ReliabilitySnapshot, ServiceError } from '@stopover/contracts';
import { Button, InlineMessage } from '@stopover/ui';
import { Panel } from '../components/parts';
import type { SloSettings } from '../model';
import { MeasuredReport } from './measured-view';

export function LocalApiView({
  snapshot,
  error,
  settings,
  onSettingsChange,
  onRefresh,
  localMode,
}: {
  snapshot: ReliabilitySnapshot | null;
  error: ServiceError | null;
  settings: SloSettings;
  onSettingsChange: (next: SloSettings) => void;
  onRefresh: () => void;
  localMode: boolean;
}) {
  return (
    <div className="space-y-5">
      <Panel
        title="Measured on the local API"
        source="measured-local-api"
        description="Request timings recorded by the NestJS API, including time spent querying PostgreSQL and Redis."
        action={
          localMode ? (
            <Button variant="secondary" size="sm" onClick={onRefresh}>
              Refresh API measurements
            </Button>
          ) : undefined
        }
      >
        {error ? (
          <InlineMessage tone={localMode ? 'critical' : 'info'} live="polite">
            {error.message}
          </InlineMessage>
        ) : snapshot ? (
          <p role="status" className="text-sm text-slate">
            {snapshot.firstRequestAt === null
              ? 'No API requests in this window yet.'
              : 'API measurements loaded.'}
          </p>
        ) : (
          <p role="status" className="text-sm text-slate">
            Asking the metrics service…
          </p>
        )}
      </Panel>
      {snapshot ? (
        <MeasuredReport
          snapshot={snapshot}
          settings={settings}
          onSettingsChange={onSettingsChange}
        />
      ) : null}
    </div>
  );
}
