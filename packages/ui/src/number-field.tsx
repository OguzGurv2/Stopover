'use client';

import {
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { cx } from './cx.js';
import {
  controlClassName,
  describedBy,
  FieldError,
  FieldHint,
  FieldShell,
  useFieldIds,
} from './field.js';
import { IconMinus, IconPlus } from './icons.js';

type NativeNumberProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'size' | 'prefix'
>;

export interface NumberFieldProps extends NativeNumberProps {
  ref?: Ref<HTMLInputElement>;
  label: ReactNode;
  /** Empty string means "no value". */
  value: string;
  onValueChange: (value: string) => void;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  /** Unit drawn inside the control, e.g. "€". */
  prefix?: ReactNode;
  fieldClassName?: string;
}

/**
 * Whole-number input. Uses `type="text"` with `inputMode="numeric"` rather than
 * `type="number"`: no accidental scroll-wheel changes, no locale surprises, and the value the
 * user typed is the value the form sees. Callers validate and show `error`.
 */
export function NumberField({
  label,
  value,
  onValueChange,
  hint,
  error,
  hideLabel,
  prefix,
  id,
  className,
  fieldClassName,
  ...props
}: NumberFieldProps) {
  const ids = useFieldIds(id);
  return (
    <FieldShell
      ids={ids}
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={fieldClassName}
    >
      <div className="relative">
        {prefix ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate"
          >
            {prefix}
          </span>
        ) : null}
        <input
          id={ids.control}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={value}
          onChange={(event) => onValueChange(event.target.value.replace(/[^\d]/g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, hint, error)}
          className={cx(controlClassName, 'tabular', prefix ? 'pl-7' : null, className)}
          {...props}
        />
      </div>
    </FieldShell>
  );
}

export interface RangeFieldProps {
  legend: ReactNode;
  min: { label: string; value: string; name?: string };
  max: { label: string; value: string; name?: string };
  onChange: (next: { min: string; max: string }) => void;
  /** Called when the user leaves either input or presses Enter. */
  onCommit?: () => void;
  prefix?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** A pair of whole-number inputs for a lower and upper bound, grouped under one legend. */
export function RangeField({
  legend,
  min,
  max,
  onChange,
  onCommit,
  prefix,
  hint,
  error,
  disabled,
  className,
}: RangeFieldProps) {
  const ids = useFieldIds();
  const commitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onCommit?.();
    }
  };
  const shared = {
    prefix,
    disabled,
    onBlur: onCommit,
    onKeyDown: commitOnEnter,
    'aria-describedby': error ? ids.error : undefined,
    'aria-invalid': error ? true : undefined,
  } as const;
  return (
    <fieldset
      className={className}
      disabled={disabled}
      aria-describedby={hint ? ids.hint : undefined}
    >
      <legend className="mb-1 text-sm font-medium text-ink">{legend}</legend>
      {hint ? <FieldHint id={ids.hint}>{hint}</FieldHint> : null}
      <div className="grid grid-cols-2 gap-2">
        <NumberField
          {...shared}
          label={min.label}
          name={min.name}
          value={min.value}
          onValueChange={(value) => onChange({ min: value, max: max.value })}
        />
        <NumberField
          {...shared}
          label={max.label}
          name={max.name}
          value={max.value}
          onValueChange={(value) => onChange({ min: min.value, max: value })}
        />
      </div>
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
    </fieldset>
  );
}

export interface StepperFieldProps {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  onValueChange: (value: number) => void;
  /** Accessible names for the two buttons, e.g. "Remove a guest" / "Add a guest". */
  decrementLabel: string;
  incrementLabel: string;
  /** How the value is read out after a button press, e.g. (n) => `${n} guests`. */
  describeValue: (value: number) => string;
  name?: string;
  id?: string;
  hint?: ReactNode;
  className?: string;
}

/** A small integer picker: minus, the value as an editable input, plus. */
export function StepperField({
  label,
  value,
  min,
  max,
  onValueChange,
  decrementLabel,
  incrementLabel,
  describeValue,
  name,
  id,
  hint,
  className,
}: StepperFieldProps) {
  const ids = useFieldIds(id);
  const [draft, setDraft] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const step = (delta: number) => {
    const next = clamp(value + delta);
    if (next !== value) {
      onValueChange(next);
      setAnnouncement(describeValue(next));
    }
  };
  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number.parseInt(draft, 10);
    if (Number.isFinite(parsed)) onValueChange(clamp(parsed));
    setDraft(null);
  };
  const stepButton = cx(
    'flex size-11 shrink-0 items-center justify-center text-canal',
    'hover:bg-canal-tint disabled:cursor-not-allowed disabled:text-control disabled:hover:bg-transparent',
  );
  return (
    <FieldShell ids={ids} label={label} hint={hint} className={className}>
      <div className="flex w-full items-stretch overflow-hidden rounded-control border border-control bg-paper hover:border-ink">
        <button
          type="button"
          className={cx(stepButton, 'border-r border-rule')}
          aria-label={decrementLabel}
          aria-controls={ids.control}
          disabled={value <= min}
          onClick={() => step(-1)}
        >
          <IconMinus size={18} />
        </button>
        <input
          id={ids.control}
          name={name}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={draft ?? String(value)}
          onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, ''))}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              step(1);
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              step(-1);
            } else if (event.key === 'Enter') {
              commitDraft();
            }
          }}
          aria-describedby={hint ? ids.hint : undefined}
          className="tabular w-full min-w-0 bg-transparent text-center text-base text-ink focus-visible:outline-offset-[-3px]"
        />
        <button
          type="button"
          className={cx(stepButton, 'border-l border-rule')}
          aria-label={incrementLabel}
          aria-controls={ids.control}
          disabled={value >= max}
          onClick={() => step(1)}
        >
          <IconPlus size={18} />
        </button>
      </div>
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </FieldShell>
  );
}
