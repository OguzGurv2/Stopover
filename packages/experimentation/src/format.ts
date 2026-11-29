/**
 * Number formatting shared by analysis messages and the dashboard, so a figure reads the same
 * in a sentence and in a table. en-GB conventions: 10,317 · 4.21% · −0.35 pp.
 */
const MINUS = '−';

export function formatCount(n: number): string {
  return Math.round(n).toLocaleString('en-GB');
}

function signed(text: string, value: number, sign: boolean): string {
  if (value < 0) return `${MINUS}${text}`;
  return sign && value > 0 ? `+${text}` : text;
}

/** 0.04213 → "4.21%". */
export function formatPercent(rate: number, digits = 2, { sign = false } = {}): string {
  const value = rate * 100;
  return `${signed(Math.abs(value).toFixed(digits), value, sign)}%`;
}

/** Absolute difference of rates in percentage points: 0.0081 → "+0.81 pp". */
export function formatPoints(difference: number, digits = 2, { sign = true } = {}): string {
  const value = difference * 100;
  const rounded = Math.abs(value).toFixed(digits);
  return `${Number(rounded) === 0 ? rounded : signed(rounded, value, sign)} pp`;
}

/** p-values: 3 significant figures, floor at 0.0001 (smaller values are not meaningful here). */
export function formatPValue(p: number): string {
  if (p < 0.0001) return '< 0.0001';
  if (p >= 0.9995) return '1.000';
  if (p >= 0.01) return p.toFixed(3);
  return p.toPrecision(2);
}
