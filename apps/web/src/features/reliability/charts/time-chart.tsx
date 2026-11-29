'use client';

import { cx } from '@stopover/ui';
import { ChartScrubber, useChartCursor, useChartWidth } from '@/lib/interactive-chart';
import { count } from '../copy';
import type { SeriesRow } from '../model';
import { tableClass, TableView, tdClass, thClass } from '../components/parts';
import { nearestIndex, niceMax, niceTicks, timeTicks } from './scale';

const HEIGHT = 220;
const MARGIN = { top: 14, right: 16, bottom: 30, left: 56 };

export interface ChartSeries {
  label: string;
  /** Tailwind stroke class for the line, e.g. `stroke-latency-p95`. */
  stroke: string;
  /** Tailwind fill class for markers and the legend swatch. */
  fill: string;
}

export interface ReferenceLine {
  value: number;
  label: string;
}

/**
 * Lines over clock time with a crosshair. Gaps in the data (no requests in a bucket) break the
 * line rather than joining across them. Every value is also in the table view; the range input
 * steps through the same readout from the keyboard.
 */
export function TimeChart({
  rows,
  series,
  domain,
  bucketMs,
  formatValue,
  formatTime,
  tickStepMs,
  references = [],
  minYMax = 0,
  label,
  summary,
  tableCaption,
}: {
  rows: readonly SeriesRow[];
  series: readonly ChartSeries[];
  domain: [number, number];
  bucketMs: number;
  formatValue: (value: number) => string;
  formatTime: (t: number) => string;
  tickStepMs: number;
  references?: readonly ReferenceLine[];
  /** The y axis reaches at least this, so a reference line stays on the chart. */
  minYMax?: number;
  label: string;
  summary: string;
  tableCaption: string;
}) {
  const [ref, width] = useChartWidth();
  const [from, to] = domain;
  const plotWidth = Math.max(120, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const observed = rows.flatMap((r) => r.values.filter((v): v is number => v !== null));
  const yMax = niceMax(Math.max(minYMax, ...observed, ...references.map((r) => r.value * 1.15), 0));
  const x = (t: number) => MARGIN.left + ((t - from) / Math.max(1, to - from)) * plotWidth;
  const y = (v: number) => MARGIN.top + plotHeight - (v / yMax) * plotHeight;
  const yTicks = niceTicks(0, yMax, 4);
  const xTicks = timeTicks(from, to, tickStepMs * (width < 480 ? 2 : 1));

  const paths = series.map((_, s) => {
    let d = '';
    const lone: { t: number; v: number }[] = [];
    let run: { t: number; v: number }[] = [];
    const flush = () => {
      if (run.length === 1) lone.push(run[0]!);
      run.forEach((p, i) => {
        d += `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
      });
      run = [];
    };
    let previous: number | null = null;
    for (const row of rows) {
      const v = row.values[s] ?? null;
      const centre = row.t + bucketMs / 2;
      if (v === null || (previous !== null && row.t - previous > bucketMs * 1.5)) flush();
      if (v !== null) run.push({ t: centre, v });
      previous = row.t;
    }
    flush();
    return { d, lone };
  });

  const times = rows.map((r) => r.t + bucketMs / 2);
  const { active, plot, scrubber } = useChartCursor((pointerX) => {
    if (rows.length === 0) return null;
    const t = from + ((pointerX - MARGIN.left) / plotWidth) * (to - from);
    return nearestIndex(times, t);
  });
  const activeRow = active === null ? null : rows[Math.min(active, rows.length - 1)];
  const tooltipLeft = activeRow
    ? Math.min(Math.max(x(activeRow.t + bucketMs / 2), 90), width - 90)
    : 0;

  return (
    <figure className="min-w-0">
      {series.length > 1 ? (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate" aria-hidden="true">
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span className={cx('h-0.5 w-4 rounded-full', s.fill)} /> {s.label}
            </li>
          ))}
          {references.map((r) => (
            <li key={r.label} className="flex items-center gap-2">
              <span className="h-px w-4 bg-caution" /> {r.label}
            </li>
          ))}
        </ul>
      ) : references.length > 0 ? (
        <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate" aria-hidden="true">
          {references.map((r) => (
            <li key={r.label} className="flex items-center gap-2">
              <span className="h-px w-4 bg-caution" /> {r.label}
            </li>
          ))}
        </ul>
      ) : null}
      <div ref={ref} role="img" aria-label={`${label}. ${summary}`} className="relative">
        <svg
          width={width}
          height={HEIGHT}
          className="block max-w-full touch-pan-y touch-pinch-zoom select-none"
          {...plot}
          aria-hidden="true"
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={y(tick)}
                y2={y(tick)}
                className="stroke-rule"
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 8}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-slate text-xs tabular"
              >
                {formatValue(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text
              key={tick}
              x={x(tick)}
              y={HEIGHT - 8}
              textAnchor="middle"
              className="fill-slate text-xs tabular"
            >
              {formatTime(tick)}
            </text>
          ))}
          {references.map((r) => (
            <line
              key={r.label}
              x1={MARGIN.left}
              x2={MARGIN.left + plotWidth}
              y1={y(r.value)}
              y2={y(r.value)}
              className="stroke-caution"
              strokeWidth={1}
            />
          ))}
          {paths.map((p, s) => (
            <g key={series[s]!.label}>
              <path
                d={p.d}
                fill="none"
                className={series[s]!.stroke}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {p.lone.map((point) => (
                <circle
                  key={point.t}
                  cx={x(point.t)}
                  cy={y(point.v)}
                  r={4}
                  className={cx(series[s]!.fill, 'stroke-paper')}
                  strokeWidth={2}
                />
              ))}
            </g>
          ))}
          {activeRow ? (
            <g>
              <line
                x1={x(activeRow.t + bucketMs / 2)}
                x2={x(activeRow.t + bucketMs / 2)}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
                className="stroke-slate"
                strokeWidth={1}
              />
              {activeRow.values.map((v, s) =>
                v === null ? null : (
                  <circle
                    key={series[s]!.label}
                    cx={x(activeRow.t + bucketMs / 2)}
                    cy={y(v)}
                    r={4.5}
                    className={cx(series[s]!.fill, 'stroke-paper')}
                    strokeWidth={2}
                  />
                ),
              )}
            </g>
          ) : null}
        </svg>
        {activeRow ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-44 -translate-x-1/2 rounded-control border border-rule bg-paper px-3 py-2 text-xs shadow-float"
            style={{ left: tooltipLeft }}
          >
            <p className="text-slate tabular">
              {formatTime(activeRow.t)}, {count(activeRow.valid)} requests
            </p>
            {series.map((s, i) => (
              <p key={s.label} className="mt-0.5 flex items-center gap-2">
                <span aria-hidden="true" className={cx('h-0.5 w-3 rounded-full', s.fill)} />
                <span className="font-semibold text-ink tabular">
                  {activeRow.values[i] === null ? 'none' : formatValue(activeRow.values[i]!)}
                </span>
                <span className="text-slate">{s.label}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <ChartScrubber
        label={`Step through ${label.toLowerCase()}`}
        count={rows.length}
        {...scrubber}
        describePoint={(index) => {
          const row = rows[index]!;
          const values = series.map((s, i) => {
            const value = row.values[i];
            return `${s.label} ${value == null ? 'none' : formatValue(value)}`;
          });
          return `${formatTime(row.t)}: ${values.join(', ')}`;
        }}
      />
      <TableView>
        <table className={tableClass}>
          <caption className="sr-only">{tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Time
              </th>
              <th scope="col" className={thClass}>
                Requests
              </th>
              {series.map((s) => (
                <th key={s.label} scope="col" className={thClass}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.t}>
                <td className={tdClass}>{formatTime(row.t)}</td>
                <td className={tdClass}>{count(row.valid)}</td>
                {row.values.map((v, i) => (
                  <td key={series[i]!.label} className={tdClass}>
                    {v === null ? 'none' : formatValue(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </figure>
  );
}
