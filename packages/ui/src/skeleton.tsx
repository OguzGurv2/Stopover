import type { HTMLAttributes } from 'react';
import { cx } from './cx.js';

/**
 * Placeholder block for content that is loading. Hidden from assistive technology: announce
 * loading once on the region (`aria-busy`, a status message), not per block.
 */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cx('animate-pulse rounded-plate bg-rule/60 motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
