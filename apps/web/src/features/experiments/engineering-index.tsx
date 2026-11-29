import { SEARCH_CARD_EXPERIMENT, formatCount } from '@stopover/experimentation';
import { Badge } from '@stopover/ui';
import Link from 'next/link';
import { routes } from '@/lib/routes';
import type { ReactNode } from 'react';

function Board({
  title,
  href,
  status,
  children,
  facts,
}: {
  title: string;
  href?: string;
  status: ReactNode;
  children: ReactNode;
  facts: string[];
}) {
  return (
    <li className="relative grid gap-4 rounded-panel border border-rule bg-paper p-5 has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-canal sm:grid-cols-[minmax(0,1fr)_16rem] sm:gap-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="display-tight text-3xl text-ink">
            {href ? (
              <Link
                href={href}
                className="after:absolute after:inset-0 after:rounded-panel after:content-[''] hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:outline-none"
              >
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
          {status}
        </div>
        <div className="mt-2 max-w-[64ch] text-base text-ink">{children}</div>
      </div>
      <ul className="space-y-1.5 border-t border-rule pt-4 text-sm text-slate sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </li>
  );
}

/** /engineering/: the index of the engineering dashboards. */
export function EngineeringIndex() {
  const plan = SEARCH_CARD_EXPERIMENT.plan;
  return (
    <>
      <section aria-labelledby="engineering-title" className="border-b border-rule bg-paper">
        <div className="mx-auto max-w-6xl px-4 pt-6 pb-6 sm:px-6 lg:pt-8">
          <h1 id="engineering-title" className="display-tight text-4xl text-ink sm:text-5xl">
            Engineering
          </h1>
          <p className="mt-2 max-w-[68ch] text-base text-slate">
            How Stopover is measured and kept honest. Every figure on these pages says where it came
            from: simulated, recorded in this browser, or measured against the local API.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <ul className="space-y-4">
          <Board
            title="Experiments"
            href={routes.experiments()}
            status={<Badge tone="positive">Live</Badge>}
            facts={[
              'Search card design, A/B, 50/50',
              `Planned: ${formatCount(plan.sampleSizePerVariant)} participants per variant`,
              'Seeded simulator and your own demo events',
            ]}
          >
            The search-card A/B test: deterministic assignment, exposure logging, conversion
            funnels, intervals and a z-test, sample-ratio checks, and a verdict that stays
            &ldquo;not decision-ready&rdquo; until the fixed-horizon plan is met.
          </Board>
          <Board
            title="Reliability"
            href={routes.reliability()}
            status={<Badge tone="positive">Live</Badge>}
            facts={[
              'Search: 99.5% succeed, 95% within 400 ms',
              'Reservations: 99.9% succeed, 99% within 1 s',
              'Measured in your browser, plus a simulated 28 days',
            ]}
          >
            Service-level indicators against objectives, error budgets and multi-window burn-rate
            alerts. Switch on failure scenarios (slow responses, cache misses, an outage, partial
            failures, timeouts, reservation conflicts) and watch the marketplace degrade and
            recover.
          </Board>
        </ul>
      </div>
    </>
  );
}
