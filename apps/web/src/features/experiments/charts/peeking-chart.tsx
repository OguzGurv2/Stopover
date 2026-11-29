'use client';

import { formatCount, type CumulativeView, type Look } from '@stopover/experimentation';
import { useId, useState, type PointerEvent } from 'react';
import { pointsInterval, pValue } from '../copy';
import { tableClass, tdClass, thClass, TableView } from '../components/parts';
import { niceTicks } from './interval-chart';
import { useElementWidth } from './use-element-width';

const HEIGHT = 240;
const MARGIN = { top: 16, right: 16, bottom: 40, left: 52 };
const P_FLOOR = 1e-4;
const P_TICKS = [1, 0.1, 0.01, 0.001, 0.0001];

function pOf(look: Look): number | null {
  return look.pValue.defined ? Math.max(P_FLOOR, look.pValue.value) : null;
}

/**
 * The primary metric's p-value after each look at a growing sample, for one run. Log scale, so
 * that the 0.05 threshold and the values below it are readable. The x axis always reaches the
 * planned sample, so a short run shows how far it is from the plan.
 */
export function PeekingChart({ view, alpha }: { view: CumulativeView; alpha: number }) {
  const [ref, width] = useElementWidth<HTMLDivElement>(720);
  const [active, setActive] = useState<number | null>(null);
  const sliderId = useId();
  const looks = view.looks;
  const last = looks.at(-1);
  const xMax = Math.max(last?.participants ?? 0, view.plannedTotal, 1);
  const plotWidth = Math.max(120, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (n: number) => MARGIN.left + (n / xMax) * plotWidth;
  const y = (p: number) => MARGIN.top + (-Math.log10(p) / -Math.log10(P_FLOOR)) * plotHeight;
  const xTicks = niceTicks(0, xMax, width < 480 ? 3 : 5);

  let path = '';
  let open = false;
  for (const look of looks) {
    const p = pOf(look);
    if (p === null) {
      open = false;
      continue;
    }
    path += `${open ? 'L' : 'M'}${x(look.participants).toFixed(1)},${y(p).toFixed(1)}`;
    open = true;
  }

  const crossings = looks.filter((l) => l.pValue.defined && l.pValue.value < alpha).length;
  const finalP = last?.pValue.defined ? last.pValue.value : null;
  const summary =
    looks.length === 0
      ? 'No participants yet.'
      : `${looks.length} looks from ${formatCount(looks[0]!.participants)} to ${formatCount(last!.participants)} participants. The p-value was below ${alpha} at ${crossings} of them${finalP === null ? '' : ` and is ${pValue(finalP)} at the last`}. Planned sample: ${formatCount(view.plannedTotal)}${view.plannedAt === null ? ', not reached in this run' : `, reached at ${formatCount(view.plannedAt)}`}.`;

  const nearest = (clientX: number, left: number) => {
    const n = ((clientX - left - MARGIN.left) / plotWidth) * xMax;
    let best = 0;
    looks.forEach((look, i) => {
      if (Math.abs(look.participants - n) < Math.abs(looks[best]!.participants - n)) best = i;
    });
    return best;
  };
  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (looks.length === 0) return;
    setActive(nearest(event.clientX, event.currentTarget.getBoundingClientRect().left));
  };
  const activeLook = active === null ? null : (looks[active] ?? null);
  const activeP = activeLook ? pOf(activeLook) : null;
  const tooltipLeft = activeLook
    ? Math.min(Math.max(x(activeLook.participants), 90), width - 90)
    : 0;

  return (
    <figure>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate" aria-hidden="true">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-4 rounded-full bg-ink" /> p-value of this run
        </li>
        <li className="flex items-center gap-2">
          <span className="h-3 w-4 rounded-[2px] border-t border-caution bg-caution-tint" /> Below{' '}
          {alpha}: where a peeker would stop and declare a winner
        </li>
      </ul>
      <div
        ref={ref}
        role="img"
        aria-label={`P-value after each look, log scale. ${summary}`}
        className="relative"
      >
        <svg
          width={width}
          height={HEIGHT}
          className="block touch-none select-none"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive(null)}
          aria-hidden="true"
        >
          {/* Region below α: where a peeker would declare a winner. */}
          <rect
            x={MARGIN.left}
            y={y(alpha)}
            width={plotWidth}
            height={MARGIN.top + plotHeight - y(alpha)}
            className="fill-caution-tint"
          />
          {P_TICKS.map((p) => (
            <g key={p}>
              <line
                x1={MARGIN.left}
                x2={MARGIN.left + plotWidth}
                y1={y(p)}
                y2={y(p)}
                className="stroke-rule"
                strokeWidth={1}
              />
              <text
                x={MARGIN.left - 8}
                y={y(p)}
                dy="0.32em"
                textAnchor="end"
                className="fill-slate text-xs tabular"
              >
                {p}
              </text>
            </g>
          ))}
          <line
            x1={MARGIN.left}
            x2={MARGIN.left + plotWidth}
            y1={y(alpha)}
            y2={y(alpha)}
            className="stroke-caution"
            strokeWidth={1}
          />
          {xTicks.map((tick) => (
            <text
              key={tick}
              x={x(tick)}
              y={MARGIN.top + plotHeight + 18}
              textAnchor="middle"
              className="fill-slate text-xs tabular"
            >
              {tick >= 10_000 ? `${tick / 1000}K` : formatCount(tick)}
            </text>
          ))}
          <text
            x={MARGIN.left + plotWidth}
            y={HEIGHT - 4}
            textAnchor="end"
            className="fill-slate text-xs"
          >
            Exposed participants
          </text>
          <line
            x1={x(view.plannedTotal)}
            x2={x(view.plannedTotal)}
            y1={MARGIN.top}
            y2={MARGIN.top + plotHeight}
            className="stroke-ink"
            strokeWidth={1}
          />
          <text
            x={x(view.plannedTotal) - 6}
            y={MARGIN.top + 10}
            textAnchor="end"
            className="fill-ink text-xs font-medium"
          >
            Planned sample
          </text>
          <path
            d={path}
            fill="none"
            className="stroke-ink"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {last && pOf(last) !== null ? (
            <circle
              cx={x(last.participants)}
              cy={y(pOf(last)!)}
              r={4}
              className="fill-ink stroke-paper"
              strokeWidth={2}
            />
          ) : null}
          {activeLook ? (
            <g>
              <line
                x1={x(activeLook.participants)}
                x2={x(activeLook.participants)}
                y1={MARGIN.top}
                y2={MARGIN.top + plotHeight}
                className="stroke-slate"
                strokeWidth={1}
              />
              {activeP !== null ? (
                <circle
                  cx={x(activeLook.participants)}
                  cy={y(activeP)}
                  r={5}
                  className="fill-ink stroke-paper"
                  strokeWidth={2}
                />
              ) : null}
            </g>
          ) : null}
        </svg>
        {activeLook ? (
          <div
            className="pointer-events-none absolute top-2 z-10 w-44 -translate-x-1/2 rounded-control border border-rule bg-paper px-3 py-2 text-xs shadow-float"
            style={{ left: tooltipLeft }}
          >
            <p className="text-sm font-semibold text-ink tabular">
              {activeLook.pValue.defined ? pValue(activeLook.pValue.value) : 'p not defined'}
            </p>
            <p className="text-slate tabular">
              {formatCount(activeLook.participants)} participants
            </p>
            <p className="text-slate tabular">Difference {pointsInterval(activeLook.interval)}</p>
          </div>
        ) : null}
      </div>
      {looks.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <label htmlFor={sliderId} className="text-sm text-slate">
            Step through the looks
          </label>
          <input
            id={sliderId}
            type="range"
            min={0}
            max={looks.length - 1}
            step={1}
            value={active ?? looks.length - 1}
            aria-valuetext={
              activeLook
                ? `${formatCount(activeLook.participants)} participants, ${activeLook.pValue.defined ? pValue(activeLook.pValue.value) : 'p not defined'}`
                : undefined
            }
            onChange={(event) => setActive(Number(event.target.value))}
            onFocus={() => setActive((a) => a ?? looks.length - 1)}
            onBlur={() => setActive(null)}
            className="h-8 min-w-40 flex-1 cursor-pointer accent-canal sm:max-w-72"
          />
        </div>
      ) : null}
      <TableView summary="Show every look">
        <table className={tableClass}>
          <caption className="sr-only">
            P-value and interval for the difference after each look
          </caption>
          <thead>
            <tr>
              <th scope="col" className={thClass}>
                Participants
              </th>
              <th scope="col" className={thClass}>
                p-value
              </th>
              <th scope="col" className={thClass}>
                Difference, interval
              </th>
            </tr>
          </thead>
          <tbody>
            {looks.map((look) => (
              <tr key={look.participants}>
                <td className={tdClass}>{formatCount(look.participants)}</td>
                <td className={tdClass}>
                  {look.pValue.defined ? pValue(look.pValue.value) : look.pValue.reason}
                </td>
                <td className={tdClass}>{pointsInterval(look.interval)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableView>
    </figure>
  );
}
