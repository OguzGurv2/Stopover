import { Badge, cx } from '@stopover/ui';
import type { ReactNode } from 'react';

export type DataSource = 'simulated' | 'demo' | 'local';

export const SOURCE_LABEL: Readonly<Record<DataSource, string>> = {
  simulated: 'Simulated',
  demo: 'Your demo data',
  local: 'Local API data',
};

/** Every panel names where its numbers come from. */
export function SourceTag({ source }: { source: DataSource }) {
  return <Badge>{SOURCE_LABEL[source]}</Badge>;
}

/** Fill class of each arm's series colour, by position (A, B). Charts only, never text. */
export const SERIES_FILL = ['bg-series-a', 'bg-series-b'] as const;
export const SERIES_STROKE = ['stroke-series-a', 'stroke-series-b'] as const;

export function seriesFill(index: number): string {
  return SERIES_FILL[index] ?? 'bg-slate';
}

/** The legend mark of an arm: its colour swatch beside its letter and name, in text colours. */
export function ArmKey({
  variant,
  index,
  short = false,
  className,
}: {
  variant: { letter: string; variant: { name: string } };
  index: number;
  short?: boolean;
  className?: string;
}) {
  return (
    <span className={cx('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className={cx('size-2.5 shrink-0 rounded-[2px]', seriesFill(index))}
      />
      <span>
        <span className="font-semibold text-ink">{variant.letter}</span>
        {short ? null : <span className="text-slate"> {variant.variant.name}</span>}
      </span>
    </span>
  );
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
  source?: DataSource;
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
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 id={headingId} className="display-tight text-2xl text-ink">
            {title}
          </h3>
          {description ? (
            <p className="mt-1 max-w-[68ch] text-sm text-slate">{description}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {source ? <SourceTag source={source} /> : null}
        </div>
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
    <details className="group mt-3">
      <summary className="inline-flex min-h-9 cursor-pointer items-center text-sm font-medium text-canal hover:underline">
        {summary}
      </summary>
      <div className="mt-2 overflow-x-auto">{children}</div>
    </details>
  );
}

export const tableClass = 'w-full border-collapse text-left text-sm tabular';
export const thClass = 'border-b border-rule py-2 pr-4 font-medium text-slate last:pr-0';
export const tdClass = 'border-b border-rule/70 py-2 pr-4 align-top text-ink last:pr-0';
