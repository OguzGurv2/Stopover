'use client';

import type { FaultScenario } from '@stopover/contracts';
import { Button, IconAlert } from '@stopover/ui';
import Link from 'next/link';
import { routes } from '@/lib/routes';
import { SCENARIO_LABELS, turnOffFaults } from '@/platform';

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** Loaded only while a failure scenario is on (see `FaultBannerGate`). */
export default function FaultBanner({ active }: { active: readonly FaultScenario[] }) {
  const names = active.map((id) => SCENARIO_LABELS[id].toLowerCase());
  return (
    <section
      aria-label="Failure simulation"
      className="border-b border-caution/40 bg-caution-tint text-ink"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:px-6">
        <p className="flex min-w-0 flex-1 basis-72 gap-2.5 text-sm">
          <IconAlert size={20} className="shrink-0 text-caution" />
          <span>
            <span className="font-semibold">Failure simulation on: {list(names)}.</span> Requests
            from this browser are slowed down or failed on purpose, so pages here may degrade.
          </span>
        </p>
        <div className="flex items-center gap-4">
          <Link
            href={routes.reliability()}
            className="text-sm font-medium text-canal underline-offset-4 hover:underline"
          >
            Reliability dashboard
          </Link>
          <Button size="sm" variant="secondary" onClick={turnOffFaults}>
            Turn off
          </Button>
        </div>
      </div>
    </section>
  );
}
