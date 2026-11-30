import { SEARCH_CARD_EXPERIMENT, formatCount } from '@stopover/experimentation';
import { IconArrowLeft } from '@stopover/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { routes } from '@/lib/routes';

function Board({
  title,
  href,
  children,
  facts,
}: {
  title: string;
  href: string;
  children: ReactNode;
  facts: string[];
}) {
  return (
    <li className="group relative flex flex-col gap-5 rounded-panel border border-rule bg-paper p-5 transition-[border-color,box-shadow] hover:border-canal/50 hover:shadow-card has-[a:focus-visible]:outline-3 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-canal sm:p-7">
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-3">
          <h2 className="display-tight text-3xl text-ink sm:text-4xl">
            <Link
              href={href}
              className="after:absolute after:inset-0 after:rounded-panel after:content-[''] hover:underline hover:decoration-2 hover:underline-offset-4 focus-visible:outline-none"
            >
              {title}
            </Link>
          </h2>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-canal-tint text-canal motion-safe:transition-transform motion-safe:group-hover:translate-x-1">
            <IconArrowLeft size={21} className="rotate-180" />
          </span>
        </div>
        <p className="mt-3 max-w-[64ch] text-base text-slate">{children}</p>
      </div>
      <ul className="mt-auto space-y-1.5 rounded-control border-l-2 border-brand-sky bg-mist px-4 py-3 text-sm font-medium text-ink">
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
      <section
        aria-labelledby="engineering-title"
        className="mx-auto max-w-6xl px-4 pt-5 sm:px-6 sm:pt-8"
      >
        <div className="rounded-panel bg-ink px-6 py-8 sm:px-9 sm:py-11">
          <h1 id="engineering-title" className="display-tight text-4xl text-brand-sky sm:text-5xl">
            Engineering
          </h1>
          <p className="mt-3 max-w-[59ch] text-base text-white/90 sm:text-lg">
            Run a search-card experiment, simulate an outage, or inspect data measured in your
            browser and the local API.
          </p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        <ul className="grid gap-4 md:grid-cols-2">
          <Board
            title="Experiments"
            href={routes.experiments()}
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
