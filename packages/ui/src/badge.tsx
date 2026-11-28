import type { HTMLAttributes } from 'react';
import { cx } from './cx.js';

export type Tone = 'neutral' | 'info' | 'positive' | 'caution' | 'critical';

const TONE: Record<Tone, string> = {
  neutral: 'bg-mist text-slate border-rule',
  info: 'bg-canal-tint text-canal border-canal/25',
  positive: 'bg-positive-tint text-positive border-positive/25',
  caution: 'bg-caution-tint text-caution border-caution/25',
  critical: 'bg-critical-tint text-critical border-critical/25',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: Tone;
}

/** A short status label. Never the only carrier of meaning: the text says it, colour supports it. */
export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-plate border px-1.5 py-0.5 text-xs font-medium leading-4',
        TONE[tone],
        className,
      )}
      {...props}
    />
  );
}
