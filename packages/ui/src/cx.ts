/** Joins class names, skipping falsy values. Deliberately tiny: no conflict resolution. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
