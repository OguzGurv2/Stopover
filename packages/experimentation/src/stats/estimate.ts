/**
 * A number that may not exist. Statistics here never return NaN or Infinity: when a quantity is
 * undefined (a rate with no participants, an uplift relative to a zero control rate, a test
 * with no variance) the result says so and why, in words the dashboard shows as is.
 */
export type Estimate<T> = { defined: true; value: T } | { defined: false; reason: string };

export function defined<T>(value: T): Estimate<T> {
  return { defined: true, value };
}

export function undefinedBecause<T = never>(reason: string): Estimate<T> {
  return { defined: false, reason };
}

/** A closed interval [lower, upper]. */
export interface Interval {
  lower: number;
  upper: number;
}

/** Throws for counts that cannot describe a proportion (a programming error, not bad data). */
export function assertCounts(successes: number, trials: number, label = 'counts'): void {
  if (!Number.isInteger(successes) || !Number.isInteger(trials)) {
    throw new RangeError(`${label}: successes and trials must be integers`);
  }
  if (successes < 0 || trials < 0 || successes > trials) {
    throw new RangeError(`${label}: need 0 ≤ successes ≤ trials, got ${successes}/${trials}`);
  }
}

export function assertProbability(value: number, label: string): void {
  if (!(value > 0 && value < 1)) {
    throw new RangeError(`${label} must be strictly between 0 and 1, got ${value}`);
  }
}
