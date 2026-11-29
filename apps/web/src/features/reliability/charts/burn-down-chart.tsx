'use client';

import { DAY_MS } from '@stopover/domain';
import { cx } from '@stopover/ui';
import { useId, useState, type PointerEvent } from 'react';
import { day, dayTime, percent } from '../copy';
import type { AlertLogEntry, BurnDownPoint } from '../model';
import { tableClass, TableView, tdClass, thClass } from '../components/parts';
import { nearestIndex, niceTicks, useElementWidth } from './scale';

const PLOT_HEIGHT = 200;
const STRIP = 14;
const MARGIN = { top: 18, right: 16, left: 52 };

export interface ChartIncident {
  number: number;
  start: number;
  end: number;
  label: string;
}

/**
 * Error budget left across a window (one line, in ink), against the steady spend that would
 * use exactly the whole budget by the end (a slate hairline). Shaded bands mark the scripted
 * incidents, numbered in time order; the strips underneath show when each kind of alert was
 * firing.
 */
export function BurnDownChart({
  points,
  from,
  to,
  incidents,
  alerts,
  summary,
}: {
  points: readonly BurnDownPoint[];
  from: number;
  to: number;
  incidents: readonly ChartIncident[];
  alerts: readonly AlertLogEntry[];
  summary: string;
}) {
  const [ref, width] = useElementWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | null>(null);
  const sliderId = useId();
  const plotWidth = Math.max(160, width - MARGIN.left - MARGIN.right);
  const lowest = Math.min(0, ...points.map((p) => p.remaining));
  const yMin = lowest < 0 ? Math.floor(lowest * 4) / 4 : -0.1;
  const x = (t: number) => MARGIN.left + ((t - from) / Math.max(1, to - from)) * plotWidth;
  const y = (v: number) => MARGIN.top + ((1 - v) / (1 - yMin)) * PLOT_HEIGHT;
  const yTicks = niceTicks(Math.max(yMin, -1), 1, 4).filter((v) => v >= yMin);
  const days = Math.round((to - from) / DAY_MS);
  const dayStep = days > 14 ? 7 : days > 7 ? 2 : 1;
  const xTicks: number[] = [];
  for (let t = from; t <= to; t += dayStep * DAY_MS) xTicks.push(t);
  const stripTop = MARGIN.top + PLOT_HEIGHT + 30;
  const height = stripTop + 2 * (STRIP + 8) + 4;
  const path = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.remaining).toFixed(1)}`)
    .join('');
  const last = points.at(-1);
  const times = points.map((p) => p.t);

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const t = from + ((event.clientX - box.left - MARGIN.left) / plotWidth) * (to - from);
    setActive(nearestIndex(times, t));
  };
  const point = active === null ? null : (points[active] ?? null);
  const firingAt = (t: number) =>
    alerts.filter((a) => a.firedAt <= t && (a.resolvedAt === null || a.resolvedAt > t));
  const tooltipLeft = point ? Math.min(Math.max(x(point.t), 100), width - 100) : 0;
  const dailyRows = points.filter((p, i) => i === points.length - 1 || (p.t - from) % DAY_MS === 0);

  const strips = [
    { severity: 'page' as const, label: 'Page', fill: 'fill-critical' },
    { severity: 'ticket' as const, label: 'Ticket', fill: 'fill-caution' },
  ];

  return (
    <figure className="min-w-0">
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate" aria-hidden="true">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full bg-ink" /> Budget left
        </li>
        <li className="flex items-center gap-2">
          <span className="h-px w-4 bg-slate" /> Steady spend: exactly the whole budget by the end
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-4 rounded-[2px] bg-platform" /> Incident
        </li>
      </ul>
      <div
        ref={ref}
        role="img"
        aria-label={`Error budget burn-down. ${summary}`}
        className="relative"
      >
        <svg
          width={width}
          height={height}
          className="block touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
          aria-hidden="true"
        >
          {incidents.map((incident) => (
            <g key={incident.number}>
              <rect
                x={x(incident.start)}
                y={MARGIN.top}
                width={Math.max(3, x(incident.end) - x(incident.start))}
                height={PLOT_HEIGHT}
                className="fill-platform"
              />
              <text
                x={x(incident.start) + Math.max(3, x(incident.end) - x(incident.start)) / 2}
                y={MARGIN.top - 5}
                textAnchor="middle"
                className="fill-ink text-xs font-semibold tabular"
              >
                {incident.number}
              </text>
            </g>
          ))}
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={y(tick)}
                y2={y(tick)}
                className={tick === 0 ? 'stroke-ink' : 'stroke-rule'}
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 8}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-slate text-xs tabular"
              >
                {percent(tick, 0)}
              </text>
            </g>
          ))}
          <line
            x1={x(from)}
            x2={x(to)}
            y1={y(1)}
            y2={y(0)}
            className="stroke-slate"
            strokeWidth={1}
          />
          {xTicks.map((tick, i) => (
            <text
              key={tick}
              x={x(tick)}
              y={MARGIN.top + PLOT_HEIGHT + 18}
              textAnchor={
                i === 0 ? 'start' : x(tick) > MARGIN.left + plotWidth - 24 ? 'end' : 'middle'
              }
              className="fill-slate text-xs tabular"
            >
              {day(tick)}
            </text>
          ))}
          <path
            d={path}
            fill="none"
            className="stroke-ink"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {last ? (
            <circle
              cx={x(last.t)}
              cy={y(last.remaining)}
              r={4}
              className="fill-ink stroke-paper"
              strokeWidth={2}
            />
          ) : null}
          {strips.map((strip, row) => {
            const top = stripTop + row * (STRIP + 8);
            return (
              <g key={strip.severity}>
                <text
                  x={MARGIN.left - 8}
                  y={top + STRIP / 2}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-slate text-xs"
                >
                  {strip.label}
                </text>
                <rect
                  x={MARGIN.left}
                  y={top}
                  width={plotWidth}
                  height={STRIP}
                  rx={3}
                  className="fill-mist"
                />
                {alerts
                  .filter((a) => a.severity === strip.severity)
                  .map((a) => (
                    <rect
                      key={`${a.ruleId}-${a.firedAt}`}
                      x={x(a.firedAt)}
                      y={top}
                      width={Math.max(3, x(a.resolvedAt ?? to) - x(a.firedAt))}
                      height={STRIP}
                      rx={2}
                      className={strip.fill}
                    />
                  ))}
              </g>
            );
          })}
          {point ? (
            <g>
              <line
                x1={x(point.t)}
                x2={x(point.t)}
                y1={MARGIN.top}
                y2={stripTop + 2 * (STRIP + 8) - 8}
                className="stroke-slate"
                strokeWidth={1}
              />
              <circle
                cx={x(point.t)}
                cy={y(point.remaining)}
                r={5}
                className="fill-ink stroke-paper"
                strokeWidth={2}
              />
            </g>
          ) : null}
        </svg>
        {point ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-52 -translate-x-1/2 rounded-control border border-rule bg-paper px-3 py-2 text-xs shadow-float"
            style={{ left: tooltipLeft }}
          >
            <p className="text-sm font-semibold text-ink tabular">
              {percent(point.remaining, 1)} left
            </p>
            <p className="text-slate tabular">{dayTime(point.t)}</p>
            {firingAt(point.t).map((a) => (
              <p key={`${a.ruleId}-${a.firedAt}`} className="text-ink">
                {a.severity === 'page' ? 'Paging' : 'Ticket'}: {a.label.toLowerCase()}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={sliderId} className="text-sm text-slate">
          Step through the hours
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={Math.max(0, points.length - 1)}
          step={1}
          value={active ?? points.length - 1}
          aria-valuetext={
            point ? `${dayTime(point.t)}: ${percent(point.remaining, 1)} left` : undefined
          }
          onChange={(event) => setActive(Number(event.target.value))}
          onFocus={() => setActive((a) => a ?? points.length - 1)}
          onBlur={() => setActive(null)}
          className="h-8 min-w-40 flex-1 cursor-pointer accent-canal sm:max-w-72"
        />
      </div>
      <TableView summary="Show budget left at the end of each day">
        <table className={tableClass}>
          <caption className="sr-only">Error budget left at the end of each day</caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Day
              </th>
              <th scope="col" className={thClass}>
                Budget left
              </th>
              <th scope="col" className={thClass}>
                Alerts fired that day
              </th>
            </tr>
          </thead>
          <tbody>
            {dailyRows.slice(1).map((p) => {
              const fired = alerts.filter((a) => a.firedAt > p.t - DAY_MS && a.firedAt <= p.t);
              return (
                <tr key={p.t}>
                  <td className={tdClass}>{day(p.t - 1)}</td>
                  <td className={cx(tdClass, p.remaining <= 0 && 'font-semibold text-critical')}>
                    {percent(p.remaining, 1)}
                  </td>
                  <td className={tdClass}>
                    {fired.length === 0
                      ? 'None'
                      : fired.map((a) => `${a.label} (${a.severity})`).join(', ')}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableView>
    </figure>
  );
}
