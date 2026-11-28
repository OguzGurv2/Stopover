'use client';

import type { ComponentType, ReactNode } from 'react';
import { cx } from './cx.js';
import { describedBy, FieldError, FieldHint, useFieldIds } from './field.js';
import type { IconProps } from './icons.js';

export interface ChoiceOption<V extends string = string> {
  value: V;
  label: string;
  icon?: ComponentType<IconProps>;
  disabled?: boolean;
}

interface ChoiceGroupBaseProps<V extends string> {
  legend: ReactNode;
  options: readonly ChoiceOption<V>[];
  /** Form field name, so the group also works in a plain GET form. */
  name: string;
  hint?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  /** Lay options out in this many columns from the `sm` breakpoint. Default 1. */
  columns?: 1 | 2;
  className?: string;
}

const optionRow = cx(
  'group flex min-h-10 cursor-pointer items-center gap-2.5 rounded-control px-2 -mx-2 text-base text-ink',
  'hover:bg-canal-tint/60 has-[:disabled]:cursor-not-allowed has-[:disabled]:text-slate',
);
const boxBase = cx(
  'size-5 shrink-0 cursor-pointer appearance-none border-2 border-control bg-paper',
  'checked:border-canal checked:bg-canal disabled:cursor-not-allowed disabled:border-rule',
  'bg-center bg-no-repeat',
);
/** White tick drawn as a data URI so the native checkbox keeps all its semantics. */
const CHECK_MARK =
  "checked:bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12.5 4.5 4.5L19 7.5'/%3E%3C/svg%3E\")]";

function Group<V extends string>({
  legend,
  hint,
  error,
  disabled,
  columns = 1,
  className,
  children,
}: Omit<ChoiceGroupBaseProps<V>, 'options' | 'name'> & { children: ReactNode }) {
  const ids = useFieldIds();
  return (
    <fieldset
      className={className}
      disabled={disabled}
      aria-describedby={describedBy(ids, hint, error)}
    >
      <legend className="mb-1 text-sm font-medium text-ink">{legend}</legend>
      {hint ? <FieldHint id={ids.hint}>{hint}</FieldHint> : null}
      <div className={cx('grid gap-x-4', columns === 2 && 'sm:grid-cols-2')}>{children}</div>
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
    </fieldset>
  );
}

export interface CheckboxGroupProps<V extends string> extends ChoiceGroupBaseProps<V> {
  value: readonly V[];
  onChange: (value: V[]) => void;
}

/** Several independent on/off choices under one legend, in option order. */
export function CheckboxGroup<V extends string>({
  options,
  name,
  value,
  onChange,
  ...group
}: CheckboxGroupProps<V>) {
  const selected = new Set(value);
  return (
    <Group {...group}>
      {options.map((option) => {
        const Icon = option.icon;
        return (
          <label key={option.value} className={optionRow}>
            <input
              type="checkbox"
              name={name}
              value={option.value}
              checked={selected.has(option.value)}
              disabled={option.disabled}
              onChange={(event) => {
                const next = new Set(selected);
                if (event.target.checked) next.add(option.value);
                else next.delete(option.value);
                onChange(options.map((o) => o.value).filter((v) => next.has(v)));
              }}
              className={cx(boxBase, 'rounded-plate', CHECK_MARK)}
            />
            {Icon ? <Icon size={18} className="shrink-0 text-slate" /> : null}
            <span>{option.label}</span>
          </label>
        );
      })}
    </Group>
  );
}

export interface RadioGroupProps<V extends string> extends ChoiceGroupBaseProps<V> {
  value: V;
  onChange: (value: V) => void;
}

/** One choice from a short list. Arrow keys move between options (native radio behaviour). */
export function RadioGroup<V extends string>({
  options,
  name,
  value,
  onChange,
  ...group
}: RadioGroupProps<V>) {
  return (
    <Group {...group}>
      {options.map((option) => (
        <label key={option.value} className={optionRow}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            disabled={option.disabled}
            onChange={() => onChange(option.value)}
            className={cx(
              boxBase,
              'rounded-full checked:bg-paper checked:shadow-[inset_0_0_0_3px_var(--color-paper),inset_0_0_0_10px_var(--color-canal)]',
            )}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </Group>
  );
}
