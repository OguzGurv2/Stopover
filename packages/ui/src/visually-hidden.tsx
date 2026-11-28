import type { ComponentPropsWithRef } from 'react';

/** Hidden on screen, read by assistive technology. */
export function VisuallyHidden({ className, ...props }: ComponentPropsWithRef<'span'>) {
  return <span className={className ? `sr-only ${className}` : 'sr-only'} {...props} />;
}
