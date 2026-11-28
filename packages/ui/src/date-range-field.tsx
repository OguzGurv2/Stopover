'use client';

import type { ReactNode } from 'react';
import { cx } from './cx.js';
import { controlClassName, describedBy, FieldError, FieldHint, useFieldIds } from './field.js';

/** `YYYY-MM-DD` plus `days`, in UTC so time zones and DST never shift the date. */
export function addIsoDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const value = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) + days * 86_400_000);
  return value.toISOString().slice(0, 10);
}

export interface DateRange {
  /** `YYYY-MM-DD`, or '' when not chosen. */
  checkIn: string;
  checkOut: string;
}

export interface DateRangeFieldProps extends DateRange {
  legend: ReactNode;
  onChange: (next: DateRange) => void;
  /** Earliest selectable check-in (usually today). */
  min?: string;
  /** Latest selectable check-out. */
  max?: string;
  labels?: { checkIn: string; checkOut: string };
  /** Form field names, so the inputs also submit in a plain GET form. */
  names?: { checkIn: string; checkOut: string };
  errors?: { checkIn?: ReactNode; checkOut?: ReactNode };
  hint?: ReactNode;
  /** Visually hide the legend (it is still announced). */
  hideLegend?: boolean;
  className?: string;
  /** Classes for the grid that holds the two inputs. */
  gridClassName?: string;
}

/**
 * Check-in and check-out as two native date inputs (the platform picker is accessible and
 * familiar on every device). Choosing a check-in on or after the current check-out moves the
 * check-out to the next day, so the range is never inverted while the user is still choosing.
 * Business rules (past dates, maximum length, booking horizon) are validated by the caller and
 * passed back as `errors`.
 */
export function DateRangeField({
  legend,
  checkIn,
  checkOut,
  onChange,
  min,
  max,
  labels = { checkIn: 'Check-in', checkOut: 'Check-out' },
  names,
  errors = {},
  hint,
  hideLegend,
  className,
  gridClassName,
}: DateRangeFieldProps) {
  const group = useFieldIds();
  const inIds = useFieldIds();
  const outIds = useFieldIds();
  const checkOutMin =
    checkIn !== '' ? addIsoDays(checkIn, 1) : min ? addIsoDays(min, 1) : undefined;

  const onCheckIn = (value: string) => {
    let nextOut = checkOut;
    if (value !== '' && (checkOut === '' || checkOut <= value)) {
      const candidate = addIsoDays(value, 1);
      nextOut = max === undefined || candidate <= max ? candidate : '';
    }
    onChange({ checkIn: value, checkOut: nextOut });
  };

  return (
    <fieldset className={className} aria-describedby={hint ? group.hint : undefined}>
      <legend className={hideLegend ? 'sr-only' : 'mb-1 text-sm font-medium text-ink'}>
        {legend}
      </legend>
      <div className={cx('grid grid-cols-2 gap-2', gridClassName)}>
        <div>
          <label htmlFor={inIds.control} className="mb-1 block text-sm font-medium text-ink">
            {labels.checkIn}
          </label>
          <input
            id={inIds.control}
            type="date"
            name={names?.checkIn}
            value={checkIn}
            min={min}
            max={max ? addIsoDays(max, -1) : undefined}
            onChange={(event) => onCheckIn(event.target.value)}
            aria-invalid={errors.checkIn ? true : undefined}
            aria-describedby={describedBy(inIds, undefined, errors.checkIn)}
            className={cx(controlClassName, 'tabular')}
          />
          {errors.checkIn ? <FieldError id={inIds.error}>{errors.checkIn}</FieldError> : null}
        </div>
        <div>
          <label htmlFor={outIds.control} className="mb-1 block text-sm font-medium text-ink">
            {labels.checkOut}
          </label>
          <input
            id={outIds.control}
            type="date"
            name={names?.checkOut}
            value={checkOut}
            min={checkOutMin}
            max={max}
            onChange={(event) => onChange({ checkIn, checkOut: event.target.value })}
            aria-invalid={errors.checkOut ? true : undefined}
            aria-describedby={describedBy(outIds, undefined, errors.checkOut)}
            className={cx(controlClassName, 'tabular')}
          />
          {errors.checkOut ? <FieldError id={outIds.error}>{errors.checkOut}</FieldError> : null}
        </div>
      </div>
      {hint ? (
        <div className="mt-1.5">
          <FieldHint id={group.hint}>{hint}</FieldHint>
        </div>
      ) : null}
    </fieldset>
  );
}
