import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentType, Ref } from 'react';
import { cx } from './cx.js';

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    'bg-canal text-white hover:bg-canal-strong active:bg-canal-strong aria-disabled:bg-slate disabled:bg-slate',
  secondary:
    'bg-paper text-canal border border-canal hover:bg-canal-tint aria-disabled:text-slate aria-disabled:border-control disabled:text-slate disabled:border-control',
  quiet:
    'text-canal underline-offset-4 hover:underline hover:bg-canal-tint/60 aria-disabled:text-slate disabled:text-slate',
  danger:
    'bg-paper text-critical border border-critical hover:bg-critical-tint aria-disabled:text-slate aria-disabled:border-control disabled:text-slate disabled:border-control',
};

const SIZE: Record<ButtonSize, string> = {
  sm: 'min-h-9 px-3 text-sm gap-1.5',
  md: 'min-h-11 px-4 text-base gap-2',
  lg: 'min-h-12 px-5 text-lg gap-2',
};

/** Class names for anything that should look like a button (links included). */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
}: ButtonStyleOptions = {}): string {
  return cx(
    'inline-flex items-center justify-center rounded-control font-medium leading-tight',
    'transition-[background-color,border-color,color,scale] duration-150 select-none motion-safe:active:scale-[0.98]',
    'disabled:cursor-not-allowed aria-disabled:cursor-not-allowed',
    VARIANT[variant],
    SIZE[size],
    fullWidth && 'w-full',
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, ButtonStyleOptions {
  ref?: Ref<HTMLButtonElement>;
  /**
   * Shows the action is in progress. The button stays focusable (aria-disabled rather than
   * disabled) so focus is not lost, and clicks are ignored.
   */
  pending?: boolean;
}

export function Button({
  variant,
  size,
  fullWidth,
  pending = false,
  className,
  type = 'button',
  onClick,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(buttonClassName({ variant, size, fullWidth }), className)}
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      onClick={(event) => {
        if (pending) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </button>
  );
}

type AnchorProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export interface LinkButtonProps extends AnchorProps, ButtonStyleOptions {
  ref?: Ref<HTMLAnchorElement>;
  /** Render through a router link (e.g. Next's `Link`) instead of a plain `<a>`. */
  as?: ComponentType<AnchorProps & { ref?: Ref<HTMLAnchorElement> }>;
}

/** A link that looks like a button. Use for navigation; use `Button` for actions. */
export function LinkButton({
  variant,
  size,
  fullWidth,
  className,
  as: Component,
  children,
  ...props
}: LinkButtonProps) {
  const classes = cx(buttonClassName({ variant, size, fullWidth }), className);
  return Component ? (
    <Component className={classes} {...props}>
      {children}
    </Component>
  ) : (
    <a className={classes} {...props}>
      {children}
    </a>
  );
}
