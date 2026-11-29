'use client';

import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';

/** The chart container's rendered width, with a compact fallback for the static export. */
export function useChartWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function useChartCursor(indexAt: (x: number) => number | null) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [focusedPoint, setFocusedPoint] = useState<number | null>(null);
  const [touchedPoint, setTouchedPoint] = useState<number | null>(null);
  const pointAt = (event: PointerEvent<SVGSVGElement>) =>
    indexAt(event.clientX - event.currentTarget.getBoundingClientRect().left);

  return {
    active: focusedPoint ?? hovered ?? touchedPoint,
    plot: {
      onPointerMove: (event: PointerEvent<SVGSVGElement>) => setHovered(pointAt(event)),
      onPointerUp: (event: PointerEvent<SVGSVGElement>) => {
        if (event.pointerType === 'touch' && event.isPrimary) setTouchedPoint(pointAt(event));
      },
      onPointerLeave: () => setHovered(null),
      onPointerCancel: () => setHovered(null),
    },
    scrubber: {
      selected: focusedPoint ?? touchedPoint,
      onChange: setFocusedPoint,
      onFocus: (index: number) => {
        setFocusedPoint(index);
        setTouchedPoint(null);
      },
      onBlur: () => setFocusedPoint(null),
    },
  };
}

export function ChartScrubber({
  label,
  count,
  selected,
  onChange,
  onFocus,
  onBlur,
  describePoint,
}: {
  label: string;
  count: number;
  selected: number | null;
  onChange: (index: number) => void;
  onFocus: (index: number) => void;
  onBlur: () => void;
  describePoint: (index: number) => string;
}) {
  const id = useId();
  if (count === 0) return null;
  const last = count - 1;
  const index = Math.min(selected ?? last, last);

  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <label htmlFor={id} className="text-sm text-slate">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={last}
        step={1}
        value={index}
        aria-valuetext={describePoint(index)}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        onFocus={() => onFocus(index)}
        onBlur={onBlur}
        className="h-8 min-w-40 flex-1 cursor-pointer accent-canal sm:max-w-72"
      />
    </div>
  );
}
