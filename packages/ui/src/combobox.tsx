'use client';

import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from './cx.js';
import { controlClassName, describedBy, FieldShell, useFieldIds } from './field.js';

export interface ComboboxOption {
  value: string;
  label: string;
  /** Secondary text shown under the label, e.g. a country. */
  description?: string;
}

export interface ComboboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'defaultValue' | 'onChange' | 'onSelect' | 'prefix'
> {
  label: ReactNode;
  /** The text in the input (free text is allowed, suggestions are optional). */
  inputValue: string;
  onInputChange: (value: string) => void;
  /** Suggestions for the current text, already filtered by the caller. */
  options: readonly ComboboxOption[];
  onSelect: (option: ComboboxOption) => void;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  prefix?: ReactNode;
  fieldClassName?: string;
  /** Status text read when the list opens or changes, e.g. (n) => `${n} suggestions`. */
  describeCount?: (count: number) => string;
}

/**
 * Editable combobox with a suggestion list (WAI-ARIA 1.2 pattern, list autocomplete without
 * inline completion). Focus stays in the input; the highlighted option is conveyed through
 * `aria-activedescendant`.
 *
 * Keys: Down/Up open the list and move the highlight, Enter picks the highlighted option,
 * Escape closes the list, Tab closes it and moves on.
 */
export function Combobox({
  label,
  inputValue,
  onInputChange,
  options,
  onSelect,
  hint,
  error,
  hideLabel,
  prefix,
  id,
  className,
  fieldClassName,
  describeCount = (count) => (count === 1 ? '1 suggestion' : `${count} suggestions`),
  onBlur,
  onFocus,
  ...props
}: ComboboxProps) {
  const ids = useFieldIds(id);
  const listId = `${ids.control}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const expanded = open && options.length > 0;
  const activeIndex = active < options.length ? active : -1;
  const optionId = (index: number) => `${listId}-${index}`;

  const choose = (option: ComboboxOption) => {
    onSelect(option);
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = options.length;
    switch (event.key) {
      case 'ArrowDown':
        if (count === 0) return;
        event.preventDefault();
        if (event.altKey) {
          setOpen(true);
          return;
        }
        setOpen(true);
        setActive((i) => (!expanded || i < 0 ? 0 : (i + 1) % count));
        return;
      case 'ArrowUp':
        if (count === 0) return;
        event.preventDefault();
        if (event.altKey) {
          setOpen(false);
          return;
        }
        setOpen(true);
        setActive((i) => (!expanded || i <= 0 ? count - 1 : i - 1));
        return;
      case 'Enter': {
        const option = expanded && activeIndex >= 0 ? options[activeIndex] : undefined;
        if (option) {
          event.preventDefault();
          choose(option);
        } else {
          setOpen(false);
        }
        return;
      }
      case 'Escape':
        if (expanded) {
          event.preventDefault();
          setOpen(false);
          setActive(-1);
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
      default:
        return;
    }
  };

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
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, hint, error)}
          autoComplete="off"
          spellCheck={false}
          value={inputValue}
          onChange={(event) => {
            onInputChange(event.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKeyDown}
          onClick={() => setOpen(true)}
          onFocus={onFocus}
          onBlur={(event) => {
            setOpen(false);
            setActive(-1);
            onBlur?.(event);
          }}
          className={cx(controlClassName, prefix ? 'pl-10' : null, className)}
          {...props}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={typeof label === 'string' ? `${label} suggestions` : undefined}
          hidden={!expanded}
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-80 overflow-auto rounded-control border border-control bg-paper py-1 shadow-float"
        >
          {options.map((option, index) => (
            // Keyboard selection happens in the input via aria-activedescendant (see onKeyDown),
            // so the option itself only needs pointer handlers.
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              // Keep focus in the input: mousedown would otherwise blur it before the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              onMouseMove={() => setActive(index)}
              className={cx(
                'flex cursor-pointer items-baseline justify-between gap-3 px-3 py-2',
                index === activeIndex ? 'bg-canal-tint' : null,
              )}
            >
              <span className="font-medium text-ink">{option.label}</span>
              {option.description ? (
                <span className="text-sm text-slate">{option.description}</span>
              ) : null}
            </li>
          ))}
        </ul>
        <span className="sr-only" role="status">
          {expanded ? describeCount(options.length) : ''}
        </span>
      </div>
    </FieldShell>
  );
}
