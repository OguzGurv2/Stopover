import { cx } from '@stopover/ui';
import type { ReactNode } from 'react';

export interface IntervalRow {
  key: string;
  label: ReactNode;
  /** Tailwind background class for the mark (a series colour, or ink for a difference). */
  markClass: string;
  point: number | null;
  lower: number | null;
  upper: number | null;
  /** Printed beside the row: the point estimate. */
  valueText: string;
}

export interface ReferenceLine {
  value: number;
  /** Printed above the plot; leave empty for a line the axis already names (zero). */
  label?: string;
  strong?: boolean;
}

/**
 * Point estimates with their intervals on one shared axis: a dot on a whisker per row, the
 * value printed at the end of the row. HTML rather than SVG so the text stays crisp and wraps at
 * any width. Decorative for assistive technology: every number is in the table beside it.
 */
export function IntervalChart({
  rows,
  domain,
  ticks,
  formatTick,
  references = [],
  className,
}: {
  rows: readonly IntervalRow[];
  domain: readonly [number, number];
  ticks: readonly number[];
  formatTick: (value: number) => string;
  references?: readonly ReferenceLine[];
  className?: string;
}) {
  const [min, max] = domain;
  const span = max - min || 1;
  const x = (value: number) => `${Math.min(100, Math.max(0, ((value - min) / span) * 100))}%`;

  return (
    <div aria-hidden="true" className={cx('text-sm', className)}>
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-center gap-x-3 sm:grid-cols-[8rem_minmax(0,1fr)_5rem]">
        {references.some((ref) => ref.label) ? (
          <>
            <div />
            <div className="relative h-5">
              {references.map((ref) =>
                ref.label ? (
                  <span
                    key={ref.label}
                    className="absolute bottom-0.5 -translate-x-1/2 text-xs font-medium whitespace-nowrap text-ink"
                    style={{ left: x(ref.value) }}
                  >
                    {ref.label}
                  </span>
                ) : null,
              )}
            </div>
            <div />
          </>
        ) : null}
        {rows.map((row) => (
          <div key={row.key} className="contents">
            <div className="py-2 text-ink">{row.label}</div>
            <div className="relative h-9">
              {ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute inset-y-0 w-px bg-rule/70"
                  style={{ left: x(tick) }}
                />
              ))}
              {references.map((ref) => (
                <span
                  key={ref.value}
                  className={cx('absolute inset-y-0 w-px', ref.strong ? 'bg-ink' : 'bg-slate')}
                  style={{ left: x(ref.value) }}
                />
              ))}
              {row.lower !== null && row.upper !== null ? (
                <>
                  <span
                    className={cx(
                      'absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full',
                      row.markClass,
                    )}
                    style={{ left: x(row.lower), width: `calc(${x(row.upper)} - ${x(row.lower)})` }}
                  />
                  <span
                    className={cx('absolute top-1/2 h-3 w-0.5 -translate-y-1/2', row.markClass)}
                    style={{ left: x(row.lower) }}
                  />
                  <span
                    className={cx(
                      'absolute top-1/2 h-3 w-0.5 -translate-x-full -translate-y-1/2',
                      row.markClass,
                    )}
                    style={{ left: x(row.upper) }}
                  />
                </>
              ) : null}
              {row.point !== null ? (
                <span
                  className={cx(
                    'absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-paper',
                    row.markClass,
                  )}
                  style={{ left: x(row.point) }}
                />
              ) : null}
            </div>
            <div className="py-2 text-right font-semibold text-ink tabular">{row.valueText}</div>
          </div>
        ))}
        <div />
        <div className="relative h-6 border-t border-rule">
          {ticks.map((tick, index) => (
            <span
              key={tick}
              className={cx(
                'absolute top-1 -translate-x-1/2 text-xs whitespace-nowrap text-slate tabular',
                // Every other label on narrow screens, so neighbours never collide.
                index % 2 === 1 && 'hidden sm:block',
              )}
              style={{ left: x(tick) }}
            >
              {formatTick(tick)}
            </span>
          ))}
        </div>
        <div />
      </div>
    </div>
  );
}

/** Ticks and a domain that both start and end on a round tick, covering [min, max]. */
export function niceScale(
  min: number,
  max: number,
  count = 5,
): { domain: [number, number]; ticks: number[] } {
  const span = max - min;
  if (!(span > 0)) return { domain: [min - 1, min + 1], ticks: [min] };
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const lower = Math.floor(min / step + 1e-9) * step;
  const upper = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let t = lower; t <= upper + step * 1e-9; t += step) ticks.push(Math.round(t / step) * step);
  return { domain: [lower, upper], ticks };
}

/** Round, evenly spaced ticks covering [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + step * 1e-9; t += step) {
    ticks.push(Math.round(t / step) * step);
  }
  return ticks;
}
