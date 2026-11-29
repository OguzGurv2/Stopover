import type { MetricSource } from '@stopover/contracts';
import { Badge, cx } from '@stopover/ui';
import type { ReactNode } from 'react';
import { SOURCE_TOKEN } from '../copy';

/**
 * The reliability dashboard's panel, source tag and table styles. They mirror the experiments
 * dashboard's look; the two features do not import each other's internals.
 */
export function SourceTag({ source }: { source: MetricSource }) {
  return <Badge className="whitespace-nowrap">{SOURCE_TOKEN[source]}</Badge>;
}

export function Panel({
  title,
  source,
  description,
  action,
  children,
  className,
  id,
}: {
  title: string;
  source?: MetricSource;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const headingId = `${id ?? title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      className={cx('rounded-panel border border-rule bg-paper p-4 sm:p-5', className)}
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 id={headingId} className="display-tight text-2xl text-ink">
            {title}
          </h3>
          {description ? (
            <div className="mt-1 max-w-[68ch] text-sm text-slate">{description}</div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {source ? <SourceTag source={source} /> : null}
        </div>
        {action ? <div className="col-span-2">{action}</div> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A disclosure holding the table twin of a chart. */
export function TableView({
  summary = 'Show the numbers',
  children,
}: {
  summary?: string;
  children: ReactNode;
}) {
  return (
    <details className="mt-3">
      <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-medium text-canal hover:underline">
        {summary}
      </summary>
      <ScrollArea label={summary} className="mt-2 max-h-96">
        {children}
      </ScrollArea>
    </details>
  );
}

/**
 * A box that scrolls when its table is wider or taller than the space. Focusable and named, so
 * keyboard users can scroll it too (WCAG 2.1.1).
 */
export function ScrollArea({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must be reachable by keyboard
    <div role="region" aria-label={label} tabIndex={0} className={cx('overflow-auto', className)}>
      {children}
    </div>
  );
}

export const tableClass = 'w-full border-collapse text-left text-sm tabular';
export const thClass =
  'border-b border-rule py-2 pr-4 font-medium whitespace-nowrap text-slate last:pr-0';
export const tdClass = 'border-b border-rule/70 py-2 pr-4 align-top text-ink last:pr-0';
export const numClass = 'text-right whitespace-nowrap';

/**
 * Error budget left, as a meter: the fill is what remains, its colour says how worried to be,
 * and the words always say the same thing.
 */
export function BudgetMeter({ remaining, label }: { remaining: number | null; label: string }) {
  const value = remaining === null ? 0 : Math.max(0, Math.min(1, remaining));
  const tone =
    remaining === null
      ? 'bg-control'
      : remaining <= 0
        ? 'bg-critical'
        : remaining < 0.25
          ? 'bg-caution'
          : 'bg-positive';
  const track =
    remaining === null
      ? 'bg-mist'
      : remaining <= 0
        ? 'bg-critical-tint'
        : remaining < 0.25
          ? 'bg-caution-tint'
          : 'bg-positive-tint';
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={
        remaining === null
          ? 'No data'
          : remaining <= 0
            ? 'Budget spent'
            : `${Math.round(remaining * 100)}% left`
      }
      className={cx('h-2 w-full overflow-hidden rounded-full', track)}
    >
      <div className={cx('h-full rounded-full', tone)} style={{ width: `${value * 100}%` }} />
    </div>
  );
}
