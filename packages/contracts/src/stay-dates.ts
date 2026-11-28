import type { z } from 'zod';

/** Shared refinement for schemas that carry a `[checkIn, checkOut)` stay. */
export function refineStayDates(
  value: { checkIn: string; checkOut: string },
  ctx: z.RefinementCtx,
): void {
  if (value.checkOut <= value.checkIn) {
    ctx.addIssue({
      code: 'custom',
      path: ['checkOut'],
      message: 'Check-out must be after check-in',
    });
  }
}
