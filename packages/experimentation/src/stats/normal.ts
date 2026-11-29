/**
 * Standard normal distribution. Absolute error below 1e-15 everywhere and relative error about
 * 1e-14 even in the far tails (checked against SciPy in the tests); the analysis needs 1e-7.
 */

const SQRT_2PI = Math.sqrt(2 * Math.PI);
/** Terms of the tail continued fraction; enough for full precision from z = 3 outwards. */
const TAIL_TERMS = 80;

/**
 * Lower tail P(Z ≤ x) for x ≤ 0, computed directly (no 1 − p cancellation).
 * - |x| < 3: Hart's double-precision rational approximation (Hart et al. 1968, algorithm 5666,
 *   as given by G. West, "Better approximations to cumulative normal functions", 2005);
 * - |x| ≥ 3: Laplace's continued fraction for the Mills ratio, evaluated backwards,
 *   φ(z) / (z + 1/(z + 2/(z + 3/(z + …)))), which keeps full relative precision in the tail.
 */
function lowerTail(xNegative: number): number {
  const z = -xNegative;
  if (z > 38.5) return 0;
  const e = Math.exp((-z * z) / 2);
  if (z < 3) {
    let n = 3.52624965998911e-2 * z + 0.700383064443688;
    n = n * z + 6.37396220353165;
    n = n * z + 33.912866078383;
    n = n * z + 112.079291497871;
    n = n * z + 221.213596169931;
    n = n * z + 220.206867912376;
    let d = 8.83883476483184e-2 * z + 1.75566716318264;
    d = d * z + 16.064177579207;
    d = d * z + 86.7807322029461;
    d = d * z + 296.564248779674;
    d = d * z + 637.333633378831;
    d = d * z + 793.826512519948;
    d = d * z + 440.413735824752;
    return (e * n) / d;
  }
  let b = z;
  for (let k = TAIL_TERMS; k >= 1; k--) b = z + k / b;
  return e / (SQRT_2PI * b);
}

/** Φ(x) = P(Z ≤ x). */
export function normalCdf(x: number): number {
  if (Number.isNaN(x)) throw new RangeError('normalCdf: x is NaN');
  return x <= 0 ? lowerTail(x) : 1 - lowerTail(-x);
}

/** P(Z ≥ x), accurate in the far upper tail too. */
export function normalSurvival(x: number): number {
  if (Number.isNaN(x)) throw new RangeError('normalSurvival: x is NaN');
  return x >= 0 ? lowerTail(-x) : 1 - lowerTail(x);
}

/** Two-sided p-value for a z statistic: P(|Z| ≥ |z|). */
export function twoSidedPValue(z: number): number {
  return Math.min(1, 2 * normalSurvival(Math.abs(z)));
}

// Acklam's rational approximation to the quantile (relative error 1.15e-9), then one Halley step
// against the accurate CDF above, which brings it to full double precision.
const A = [
  -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2,
  -3.066479806614716e1, 2.506628277459239,
] as const;
const B = [
  -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
  -1.328068155288572e1,
] as const;
const C = [
  -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
  4.374664141464968, 2.938163982698783,
] as const;
const D = [
  7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416,
] as const;
const P_LOW = 0.02425;

/** Φ⁻¹(p): the z with P(Z ≤ z) = p, for p in (0, 1). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError(`normalQuantile: p must be in (0, 1), got ${p}`);
  let x: number;
  if (p < P_LOW) {
    const q = Math.sqrt(-2 * Math.log(p));
    x =
      (((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) /
      ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1);
  } else if (p <= 1 - P_LOW) {
    const q = p - 0.5;
    const r = q * q;
    x =
      ((((((A[0] * r + A[1]) * r + A[2]) * r + A[3]) * r + A[4]) * r + A[5]) * q) /
      (((((B[0] * r + B[1]) * r + B[2]) * r + B[3]) * r + B[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x =
      -(((((C[0] * q + C[1]) * q + C[2]) * q + C[3]) * q + C[4]) * q + C[5]) /
      ((((D[0] * q + D[1]) * q + D[2]) * q + D[3]) * q + 1);
  }
  // Halley refinement. Use the tail that is small to avoid cancellation.
  const error = x <= 0 ? normalCdf(x) - p : -(normalSurvival(x) - (1 - p));
  const u = error * SQRT_2PI * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}
