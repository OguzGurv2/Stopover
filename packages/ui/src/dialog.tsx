'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cx } from './cx.js';
import { IconClose } from './icons.js';

export interface DialogProps {
  open: boolean;
  /** Called on Escape, the close button or a click on the backdrop. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Actions row, e.g. confirm and cancel buttons. */
  footer?: ReactNode;
  /** Accessible name of the close button. */
  closeLabel?: string;
  className?: string;
}

/**
 * Modal dialog on the native `<dialog>` element: `showModal()` gives focus containment, the
 * inert background, Escape handling and the top layer for free. Focus returns to whatever was
 * focused before opening.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeLabel = 'Close',
  className,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (open) return;
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target && target.isConnected) target.focus();
  }, [open]);

  return (
    // Backdrop clicks are a pointer-only shortcut; keyboard users have Escape (native) and the
    // close button, so the click handler needs no keyboard twin.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // A click whose target is the dialog element itself landed on the backdrop.
        if (event.target === event.currentTarget) onClose();
      }}
      className={cx(
        'm-auto w-[min(100%-2rem,32rem)] rounded-panel bg-paper p-0 text-ink shadow-float',
        'backdrop:bg-ink/45',
        className,
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="display-tight text-2xl text-ink">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-control text-slate hover:bg-mist hover:text-ink"
          >
            <IconClose size={20} />
          </button>
        </div>
        {description ? (
          <div id={descriptionId} className="mt-2 text-base text-slate">
            {description}
          </div>
        ) : null}
        {children ? <div className="mt-4">{children}</div> : null}
        {footer ? (
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
