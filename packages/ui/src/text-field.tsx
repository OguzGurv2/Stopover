import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from './cx.js';
import { controlClassName, describedBy, FieldShell, useFieldIds } from './field.js';

export interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'size' | 'prefix'
> {
  ref?: Ref<HTMLInputElement>;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  /** Content drawn inside the control on the left, e.g. a unit or an icon. */
  prefix?: ReactNode;
  fieldClassName?: string;
}

export function TextField({
  label,
  hint,
  error,
  hideLabel,
  prefix,
  id,
  className,
  fieldClassName,
  type = 'text',
  ...props
}: TextFieldProps) {
  const ids = useFieldIds(id);
  const input = (
    <input
      id={ids.control}
      type={type}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(ids, hint, error)}
      className={cx(controlClassName, prefix ? 'pl-8' : null, className)}
      {...props}
    />
  );
  return (
    <FieldShell
      ids={ids}
      label={label}
      hint={hint}
      error={error}
      hideLabel={hideLabel}
      className={fieldClassName}
    >
      {prefix ? (
        <div className="relative">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate"
            aria-hidden="true"
          >
            {prefix}
          </span>
          {input}
        </div>
      ) : (
        input
      )}
    </FieldShell>
  );
}
