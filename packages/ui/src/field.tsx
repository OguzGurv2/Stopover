import { useId, type ReactNode } from 'react';
import { cx } from './cx.js';
import { IconAlert } from './icons.js';

export interface FieldIds {
  control: string;
  hint: string;
  error: string;
}

/** Stable ids for a control and its hint and error text. `id` overrides the control id. */
export function useFieldIds(id?: string): FieldIds {
  const generated = useId();
  const control = id ?? `field${generated.replace(/:/g, '')}`;
  return { control, hint: `${control}-hint`, error: `${control}-error` };
}

/** `aria-describedby` for a control: hint first, then error, skipping whichever is absent. */
export function describedBy(
  ids: FieldIds,
  hint: ReactNode | undefined,
  error: ReactNode | undefined,
): string | undefined {
  const parts = [hint ? ids.hint : null, error ? ids.error : null].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export const controlClassName = cx(
  'block w-full min-h-11 rounded-control border border-control bg-paper px-3 text-base text-ink',
  'placeholder:text-slate/80',
  'hover:border-ink',
  'aria-invalid:border-critical aria-invalid:border-2',
  'disabled:cursor-not-allowed disabled:bg-mist disabled:text-slate disabled:border-rule',
);

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-critical">
      <IconAlert size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function FieldHint({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="-mt-0.5 mb-1.5 text-sm text-slate">
      {children}
    </p>
  );
}

export interface FieldShellProps {
  ids: FieldIds;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Visually hide the label (it is still announced). */
  hideLabel?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label, optional hint, the control, then any error. Hint and error are linked by aria-describedby. */
export function FieldShell({
  ids,
  label,
  hint,
  error,
  hideLabel,
  className,
  children,
}: FieldShellProps) {
  return (
    <div className={className}>
      <label
        htmlFor={ids.control}
        className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium text-ink'}
      >
        {label}
      </label>
      {hint ? <FieldHint id={ids.hint}>{hint}</FieldHint> : null}
      {children}
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
    </div>
  );
}
