'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { IconAlert } from './icons.js';

export interface ErrorSummaryItem {
  /** Id of the field to move focus to; omit for errors that are not about one field. */
  fieldId?: string;
  message: string;
}

export interface ErrorSummaryProps {
  title: ReactNode;
  errors: readonly ErrorSummaryItem[];
  /** Move focus to the summary when it appears or its errors change. Default true. */
  autoFocus?: boolean;
  children?: ReactNode;
}

/**
 * The list of problems at the top of a form, focused when it appears so keyboard and screen
 * reader users land on it. Each item links to its field.
 */
export function ErrorSummary({ title, errors, autoFocus = true, children }: ErrorSummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  const signature = errors.map((e) => `${e.fieldId ?? ''}:${e.message}`).join('|');

  useEffect(() => {
    if (autoFocus && signature !== '') ref.current?.focus();
  }, [autoFocus, signature]);

  if (errors.length === 0) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="rounded-control border-2 border-critical bg-paper px-4 py-3 focus-visible:outline-offset-4"
    >
      <h2 className="flex items-center gap-2 text-lg font-bold text-critical">
        <IconAlert size={20} />
        {title}
      </h2>
      <ul className="mt-2 list-none space-y-1 pl-7">
        {errors.map((error) => (
          <li key={`${error.fieldId ?? ''}:${error.message}`}>
            {error.fieldId ? (
              <a
                href={`#${error.fieldId}`}
                onClick={(event) => {
                  const field = document.getElementById(error.fieldId!);
                  if (field) {
                    event.preventDefault();
                    field.focus();
                    field.scrollIntoView({ block: 'center' });
                  }
                }}
                className="font-medium text-critical underline underline-offset-2"
              >
                {error.message}
              </a>
            ) : (
              <span className="text-ink">{error.message}</span>
            )}
          </li>
        ))}
      </ul>
      {children ? <div className="mt-3 pl-7">{children}</div> : null}
    </div>
  );
}
