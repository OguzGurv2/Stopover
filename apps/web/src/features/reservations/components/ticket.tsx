import { cx } from '@stopover/ui';
import type { ReactNode } from 'react';

/**
 * A reservation drawn as a ticket: the stay on the left, the price and actions on a stub to the
 * right, separated by a perforation. Used for things the guest has actually booked, nowhere else.
 */
export function Ticket({
  main,
  stub,
  muted = false,
  className,
  labelledBy,
}: {
  main: ReactNode;
  stub: ReactNode;
  muted?: boolean;
  className?: string;
  labelledBy?: string;
}) {
  return (
    <article
      aria-labelledby={labelledBy}
      className={cx(
        'relative grid rounded-panel border border-rule md:grid-cols-[minmax(0,1fr)_16rem]',
        muted ? 'bg-mist' : 'bg-paper',
        className,
      )}
    >
      <div className="min-w-0 p-4 sm:p-5">{main}</div>
      <div
        className={cx(
          'relative min-w-0 rounded-b-panel border-t-2 border-dashed border-rule p-4 sm:p-5 md:rounded-r-panel md:rounded-bl-none md:border-t-0 md:border-l-2',
          !muted && 'bg-brand-sky/30',
        )}
      >
        {/* Notches where the perforation meets the edge of the ticket. */}
        <span
          aria-hidden="true"
          className="absolute -top-[9px] -left-[9px] size-4 rounded-full border border-rule bg-platform [clip-path:inset(0_0_0_50%)] md:[clip-path:inset(50%_0_0_0)]"
        />
        <span
          aria-hidden="true"
          className="absolute -top-[9px] -right-[9px] size-4 rounded-full border border-rule bg-platform [clip-path:inset(0_50%_0_0)] md:top-auto md:right-auto md:-bottom-[9px] md:-left-[9px] md:[clip-path:inset(0_0_50%_0)]"
        />
        {stub}
      </div>
    </article>
  );
}
