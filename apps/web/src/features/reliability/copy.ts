import type { MetricSource } from '@stopover/contracts';

/**
 * Number formatting for the reliability dashboard. Every function says plainly when there is
 * nothing to show rather than printing 0 or 100 %.
 */
const COUNT = new Intl.NumberFormat('en-GB');

export function count(n: number): string {
  return COUNT.format(n);
}

/** Fractional allowances such as 6.05 allowed failures: two decimals when small, whole beyond 100. */
export function amount(n: number): string {
  return new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2,
  }).format(n);
}

/** "99.62%". Ratios near 1 get more digits so 99.95 % does not round to 100 %. */
export function percent(ratio: number | null, digits = 2): string {
  if (ratio === null) return 'no data';
  return `${(ratio * 100).toFixed(digits)}%`;
}

/** An objective as typed: 0.995 → "99.5". */
export function targetText(target: number): string {
  return String(Math.round(target * 100_000) / 1_000);
}

/** "212 ms", "1 s", "1.31 s". */
export function ms(value: number | null): string {
  if (value === null) return 'no data';
  if (value < 1_000) return `${Math.round(value)} ms`;
  return `${Number((value / 1_000).toFixed(value < 10_000 ? 2 : 1))} s`;
}

/** "3 h 21 min 36 s", "43 min 12 s", "12 s", "0 s". Days for long spans: "28 days". */
export function duration(milliseconds: number): string {
  const total = Math.round(Math.abs(milliseconds) / 1_000);
  if (total >= 2 * 86_400 && total % 86_400 === 0) return `${total / 86_400} days`;
  const h = Math.floor(total / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  const parts = [h ? `${h} h` : '', m ? `${m} min` : '', s || (!h && !m) ? `${s} s` : ''];
  return parts.filter(Boolean).join(' ');
}

/** "14.4×", "0.93×"; "no data" when the window held no qualifying requests. */
export function burn(rate: number | null): string {
  if (rate === null) return 'no data';
  if (rate === 0) return '0×';
  if (rate < 10) return `${rate.toFixed(rate < 1 ? 2 : 1)}×`;
  return `${Math.round(rate)}×`;
}

/** The source token shown on every panel, exactly as the project defines it. */
export const SOURCE_TOKEN: Readonly<Record<MetricSource, string>> = {
  'measured-browser': 'measured-browser',
  'measured-local-api': 'measured-local-api',
  simulated: 'simulated',
};

export const SOURCE_MEANING: Readonly<Record<MetricSource, string>> = {
  'measured-browser':
    'Timed in this browser around calls to the in-browser simulated backend. Real measurements of a simulation, not of a service.',
  'measured-local-api':
    'Timed by the local NestJS API against PostgreSQL and Redis. Available in local mode.',
  simulated: 'Generated from a seeded model. Not measured at all.',
};

export const SERVICE_LABEL = {
  search: 'Search',
  'stay-details': 'Stay details',
  availability: 'Availability',
  reservations: 'Reservations',
} as const;

const CLOCK = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const DAY_TIME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export const clock = (t: number) => CLOCK.format(t);
export const day = (t: number) => DAY.format(t);
export const dayTime = (t: number) => DAY_TIME.format(t);
