import type { FaultScenario } from '@stopover/contracts';

/**
 * Failure scenario settings, stored as JSON in localStorage (see `state.ts`). Every scenario
 * keeps its parameters when switched off, so switching it back on restores them.
 */
export type TimeoutScope = 'reads' | 'booking' | 'both';

export interface FaultSettings {
  /** Every measured call waits `addMs` ± `jitterMs` longer before it is sent. */
  latency: { enabled: boolean; addMs: number; jitterMs: number };
  /** Search and stay details skip the demo cache: every read is a miss. */
  'cache-miss': { enabled: boolean };
  /** Every marketplace and reservation call fails with UNAVAILABLE. */
  outage: { enabled: boolean };
  /** Reviews (stay details) and availability fail at these rates; search keeps working. */
  partial: { enabled: boolean; reviewsRate: number; availabilityRate: number };
  /**
   * At `rate`, an attempt gets no answer before its deadline. Reads are lost on the way in;
   * a reservation reaches the backend and is saved, and only the answer is lost.
   */
  timeout: { enabled: boolean; rate: number; scope: TimeoutScope };
  /** Reservation attempts fail with RESERVATION_CONFLICT at this rate. */
  conflict: { enabled: boolean; rate: number };
}

export interface FaultConfig {
  version: 1;
  /** Seeds the random draws (jitter and every rate), so a sequence of calls replays exactly. */
  seed: number;
  settings: FaultSettings;
}

export const DEFAULT_FAULT_SETTINGS: FaultSettings = {
  latency: { enabled: false, addMs: 600, jitterMs: 200 },
  'cache-miss': { enabled: false },
  outage: { enabled: false },
  partial: { enabled: false, reviewsRate: 1, availabilityRate: 1 },
  timeout: { enabled: false, rate: 0.3, scope: 'both' },
  conflict: { enabled: false, rate: 0.5 },
};

export const DEFAULT_FAULT_CONFIG: FaultConfig = {
  version: 1,
  seed: 1,
  settings: DEFAULT_FAULT_SETTINGS,
};

export const SCENARIO_LABELS: Readonly<Record<FaultScenario, string>> = {
  latency: 'Slower responses',
  'cache-miss': 'Cache misses',
  outage: 'Backend unavailable',
  partial: 'Partial failure',
  timeout: 'Request timeouts',
  conflict: 'Reservation conflicts',
};

type SettingsPatch = { [K in FaultScenario]?: Partial<FaultSettings[K]> };

export interface FaultPreset {
  id: string;
  label: string;
  description: string;
  patch: SettingsPatch;
}

/** Named combinations that resemble real incidents. Applying one switches everything else off. */
export const FAULT_PRESETS: readonly FaultPreset[] = [
  {
    id: 'peak-slowdown',
    label: 'Peak-hour slowdown',
    description:
      'Calls 300 to 600 ms slower and every read misses the cache. Latency objectives burn; nothing fails.',
    patch: {
      latency: { enabled: true, addMs: 450, jitterMs: 150 },
      'cache-miss': { enabled: true },
    },
  },
  {
    id: 'brown-out',
    label: 'Dependency brown-out',
    description:
      'Reviews fail 60% of the time and availability 40%. Retries hide some failures; pages degrade for the rest.',
    patch: { partial: { enabled: true, reviewsRate: 0.6, availabilityRate: 0.4 } },
  },
  {
    id: 'outage',
    label: 'Full outage',
    description:
      'Every marketplace and reservation call fails. Search falls back to earlier results; booking stops.',
    patch: { outage: { enabled: true } },
  },
  {
    id: 'booking-timeouts',
    label: 'Booking timeouts',
    description:
      'Reservations are saved but their answers never arrive. The same idempotency key makes retrying safe.',
    patch: { timeout: { enabled: true, rate: 1, scope: 'booking' } },
  },
  {
    id: 'sold-out-rush',
    label: 'Sold-out rush',
    description:
      'Half of all reservation attempts lose a race for the last room. A business failure, not an outage.',
    patch: { conflict: { enabled: true, rate: 0.5 } },
  },
];

/** `settings` with every scenario off and the patch applied on top. */
export function applyPreset(settings: FaultSettings, patch: SettingsPatch): FaultSettings {
  const next = { ...settings };
  for (const id of Object.keys(next) as FaultScenario[]) {
    (next as Record<FaultScenario, object>)[id] = {
      ...settings[id],
      enabled: false,
      ...patch[id],
    };
  }
  return next;
}

export function allOff(settings: FaultSettings): FaultSettings {
  return applyPreset(settings, {});
}

const clamp = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const flag = (value: unknown): boolean => value === true;

/**
 * Reads stored JSON defensively: anything missing or out of range falls back to the default,
 * and junk means "no faults". The stored value is ours, but another version of the site (or a
 * person with devtools) may have written it.
 */
export function parseFaultConfig(raw: string | null): FaultConfig {
  if (raw === null) return DEFAULT_FAULT_CONFIG;
  let input: { seed?: unknown; settings?: Record<string, Record<string, unknown> | undefined> };
  try {
    input = JSON.parse(raw) as typeof input;
  } catch {
    return DEFAULT_FAULT_CONFIG;
  }
  const s = input.settings ?? {};
  const d = DEFAULT_FAULT_SETTINGS;
  const scope = s.timeout?.scope;
  return {
    version: 1,
    seed: Math.round(clamp(input.seed, 0, 2 ** 31 - 1, 1)),
    settings: {
      latency: {
        enabled: flag(s.latency?.enabled),
        addMs: Math.round(clamp(s.latency?.addMs, 0, 10_000, d.latency.addMs)),
        jitterMs: Math.round(clamp(s.latency?.jitterMs, 0, 5_000, d.latency.jitterMs)),
      },
      'cache-miss': { enabled: flag(s['cache-miss']?.enabled) },
      outage: { enabled: flag(s.outage?.enabled) },
      partial: {
        enabled: flag(s.partial?.enabled),
        reviewsRate: clamp(s.partial?.reviewsRate, 0, 1, d.partial.reviewsRate),
        availabilityRate: clamp(s.partial?.availabilityRate, 0, 1, d.partial.availabilityRate),
      },
      timeout: {
        enabled: flag(s.timeout?.enabled),
        rate: clamp(s.timeout?.rate, 0, 1, d.timeout.rate),
        scope:
          scope === 'reads' || scope === 'booking' || scope === 'both' ? scope : d.timeout.scope,
      },
      conflict: {
        enabled: flag(s.conflict?.enabled),
        rate: clamp(s.conflict?.rate, 0, 1, d.conflict.rate),
      },
    },
  };
}

export function serialiseFaultConfig(config: FaultConfig): string {
  return JSON.stringify(config);
}
