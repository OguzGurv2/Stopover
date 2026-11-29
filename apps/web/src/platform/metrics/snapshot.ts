import {
  reliabilitySnapshotQuerySchema,
  ServiceError,
  type ReliabilitySnapshot,
  type ReliabilitySnapshotQuery,
  type RequestRecord,
} from '@stopover/contracts';
import { summariseRequests } from '@stopover/domain';

/** Summarises browser telemetry for a validated query (lazy chunk: the dashboard only). */
export function browserSnapshot(
  records: readonly RequestRecord[],
  query: ReliabilitySnapshotQuery,
  now: number,
): ReliabilitySnapshot {
  const parsed = reliabilitySnapshotQuerySchema.safeParse(query);
  if (!parsed.success) throw ServiceError.fromZodError(parsed.error, 'Invalid snapshot query');
  return summariseRequests(
    records.filter((r) => r.source === 'measured-browser'),
    {
      source: 'measured-browser',
      from: parsed.data.from,
      to: parsed.data.to,
      bucketMs: parsed.data.bucketMs,
      generatedAt: now,
    },
  );
}
