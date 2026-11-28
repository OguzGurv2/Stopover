import type { ReactNode, Ref, SelectHTMLAttributes } from 'react';
import { cx } from './cx.js';
import { controlClassName, describedBy, FieldShell, useFieldIds } from './field.js';
import { IconChevronDown } from './icons.js';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  ref?: Ref<HTMLSelectElement>;
  label: ReactNode;
  options: readonly SelectOption[];
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  fieldClassName?: string;
}

/** A native select: the most robust option on touch devices and with screen readers. */
export function SelectField({
  label,
  options,
  hint,
  error,
  hideLabel,
  id,
  className,
  fieldClassName,
  ...props
}: SelectFieldProps) {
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
        <select
          id={ids.control}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, hint, error)}
          className={cx(controlClassName, 'appearance-none pr-9', className)}
          {...props}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <IconChevronDown
          size={18}
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate"
        />
      </div>
    </FieldShell>
  );
}
