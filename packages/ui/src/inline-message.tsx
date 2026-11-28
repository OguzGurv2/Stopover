import type { ReactNode } from 'react';
import type { Tone } from './badge.js';
import { cx } from './cx.js';
import { IconAlert, IconCheck, IconInfo } from './icons.js';

const TONE: Record<Exclude<Tone, 'neutral'>, { box: string; icon: typeof IconInfo }> = {
  info: { box: 'border-canal/30 bg-canal-tint', icon: IconInfo },
  positive: { box: 'border-positive/30 bg-positive-tint', icon: IconCheck },
  caution: { box: 'border-caution/30 bg-caution-tint', icon: IconAlert },
  critical: { box: 'border-critical/30 bg-critical-tint', icon: IconAlert },
};
const ICON_COLOUR: Record<Exclude<Tone, 'neutral'>, string> = {
  info: 'text-canal',
  positive: 'text-positive',
  caution: 'text-caution',
  critical: 'text-critical',
};

export interface InlineMessageProps {
  tone?: Exclude<Tone, 'neutral'>;
  title?: ReactNode;
  children?: ReactNode;
  /** Buttons or links that resolve the message (e.g. "Try again"). */
  action?: ReactNode;
  /**
   * `polite` → role=status, `assertive` → role=alert. Leave unset for static messages that are
   * present on page load (live regions only announce changes).
   */
  live?: 'polite' | 'assertive';
  className?: string;
  id?: string;
}

/** A message in the flow of the page: what happened and what to do next. */
export function InlineMessage({
  tone = 'info',
  title,
  children,
  action,
  live,
  className,
  id,
}: InlineMessageProps) {
  const Icon = TONE[tone].icon;
  const role = live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined;
  return (
    <div
      id={id}
      role={role}
      className={cx(
        'flex gap-3 rounded-control border px-4 py-3 text-ink',
        TONE[tone].box,
        className,
      )}
    >
      <Icon size={20} className={cx('mt-0.5 shrink-0', ICON_COLOUR[tone])} />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-medium">{title}</p> : null}
        {children ? (
          <div className={cx('text-base', title ? 'mt-0.5 text-ink' : null)}>{children}</div>
        ) : null}
        {action ? <div className="mt-3 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
