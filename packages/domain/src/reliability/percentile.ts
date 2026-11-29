import type { PercentileMethod } from '@stopover/contracts';

/**
 * Percentiles of a sample.
 *
 * - `nearest-rank` (the dashboard's method): the smallest observed value such that at least
 *   p % of the sample is at or below it, i.e. the value at 1-based rank ⌈p·n/100⌉ (rank 1 for
 *   p = 0). It always returns a latency that a real request actually had, which is the honest
 *   thing to print next to "p99". Same as NumPy `method="inverted_cdf"` (Hyndman–Fan 1).
 * - `linear`: interpolates between the two closest ranks at position (n − 1)·p/100. NumPy's
 *   default (`method="linear"`, Hyndman–Fan 7). Smoother on small samples, but can report a
 *   latency no request had.
 *
 * Empty samples have no percentile (null). `p` is in percent, 0 to 100.
 */
export function percentile(
  values: readonly number[],
  p: number,
  method: PercentileMethod = 'nearest-rank',
): number | null {
  return percentiles(values, [p], method)[0] ?? null;
}

/** Several percentiles of one sample, sorting it once. */
export function percentiles(
  values: readonly number[],
  ps: readonly number[],
  method: PercentileMethod = 'nearest-rank',
): (number | null)[] {
  for (const p of ps) {
    if (!Number.isFinite(p) || p < 0 || p > 100) {
      throw new RangeError(`Percentile must be between 0 and 100, got ${p}`);
    }
  }
  const sorted = Float64Array.from(values);
  for (const value of sorted) {
    if (!Number.isFinite(value)) throw new RangeError('Percentile input must be finite numbers');
  }
  sorted.sort();
  return ps.map((p) => percentileOfSorted(sorted, p, method));
}

/**
 * The percentile of an ascending sample. Rank arithmetic uses p·n/100 (an exact integer
 * product for integer p) and a 1e-9 tolerance, so 7 % of 100 is rank 7, not 8 as 0.07·100
 * would give in binary floating point.
 */
export function percentileOfSorted(
  sorted: ArrayLike<number>,
  p: number,
  method: PercentileMethod = 'nearest-rank',
): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  if (method === 'nearest-rank') {
    const rank = Math.max(1, Math.ceil((p * n) / 100 - 1e-9));
    return sorted[Math.min(rank, n) - 1]!;
  }
  const position = ((n - 1) * p) / 100;
  const lower = Math.floor(position + 1e-9);
  const upper = Math.min(lower + 1, n - 1);
  const fraction = Math.max(0, position - lower);
  const a = sorted[lower]!;
  const b = sorted[upper]!;
  return a + (b - a) * fraction;
}
