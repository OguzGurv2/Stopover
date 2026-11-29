'use client';

import type { ServiceError } from '@stopover/contracts';
import { InlineMessage } from '@stopover/ui';
import { Panel } from '../components/parts';

/**
 * The third source, `measured-local-api`: timings the local API records itself. The dashboard
 * asks for it through the same contract as the others; this build answers that it cannot.
 */
export function LocalApiView({ error, loading }: { error: ServiceError | null; loading: boolean }) {
  return (
    <Panel
      title="Measured on the local API"
      source="measured-local-api"
      description="Request timings recorded by the NestJS API itself, around real PostgreSQL queries and Redis lookups, summarised by the same code as the browser measurements."
    >
      <div className="max-w-[72ch] space-y-3 text-base text-ink">
        <p>
          This source is available in local mode, which runs the same site against the API, a
          database and a cache started with Docker Compose. The public demo has no server, so it has
          nothing to measure here.
        </p>
        <InlineMessage tone="info" title="What this build answered" live="polite">
          {loading ? 'Asking the metrics service…' : (error?.message ?? 'No answer.')}
        </InlineMessage>
        <p className="text-sm text-slate">
          The dashboard asked for the measured-local-api source through the same metrics contract it
          uses for the browser measurements. In local mode that request goes to the API&rsquo;s
          reliability endpoint (GET /v1/metrics/reliability) and these panels fill with server-side
          numbers; browser measurements stay on their own tab, never added to them.
        </p>
      </div>
    </Panel>
  );
}
