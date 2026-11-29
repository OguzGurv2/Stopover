'use client';

import type { FaultScenario } from '@stopover/contracts';
import { Button, cx, FieldError, useFieldIds } from '@stopover/ui';
import { useState, type ReactNode } from 'react';
import {
  allOff,
  applyPreset,
  FAULT_PRESETS,
  saveFaultConfig,
  SCENARIO_LABELS,
  useFaultConfig,
  type FaultSettings,
  type TimeoutScope,
} from '@/platform';

const inputClass =
  'block min-h-9 w-full rounded-control border border-control bg-paper pr-9 pl-2.5 text-base text-ink tabular hover:border-ink aria-invalid:border-2 aria-invalid:border-critical';

/** A whole number within [min, max], saved as soon as it is valid. */
function NumberInput({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  const ids = useFieldIds();
  const [text, setText] = useState(String(value));
  const [synced, setSynced] = useState(value);
  const [error, setError] = useState<string | null>(null);
  if (synced !== value) {
    setSynced(value);
    if (Number(text) !== value) {
      setText(String(value));
      setError(null);
    }
  }
  return (
    <div className="min-w-0">
      <label htmlFor={ids.control} className="mb-1 block text-xs text-slate">
        {label}
      </label>
      <div className="relative">
        <input
          id={ids.control}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          onChange={(event) => {
            setText(event.target.value);
            const parsed = Number(event.target.value);
            if (!/^\d+$/.test(event.target.value) || parsed < min || parsed > max) {
              setError(`Enter ${min} to ${max}`);
              return;
            }
            setError(null);
            onChange(parsed);
          }}
          className={inputClass}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-slate"
        >
          {suffix}
        </span>
      </div>
      {error ? <FieldError id={ids.error}>{error}</FieldError> : null}
    </div>
  );
}

function Scenario({
  id,
  enabled,
  description,
  onToggle,
  children,
}: {
  id: FaultScenario;
  enabled: boolean;
  description: string;
  onToggle: (enabled: boolean) => void;
  children?: ReactNode;
}) {
  const ids = useFieldIds();
  return (
    <li className={cx('py-3', enabled && 'bg-caution-tint/60 -mx-4 px-4 sm:-mx-5 sm:px-5')}>
      <div className="flex items-start gap-3">
        <input
          id={ids.control}
          type="checkbox"
          checked={enabled}
          aria-describedby={ids.hint}
          onChange={(event) => onToggle(event.target.checked)}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-canal"
        />
        <div className="min-w-0 flex-1">
          <label htmlFor={ids.control} className="cursor-pointer text-base font-medium text-ink">
            {SCENARIO_LABELS[id]}
          </label>
          <p id={ids.hint} className="text-sm text-slate">
            {description}
          </p>
          {children ? <div className="mt-2 grid grid-cols-2 gap-2">{children}</div> : null}
        </div>
      </div>
    </li>
  );
}

const SCOPES: { value: TimeoutScope; label: string }[] = [
  { value: 'reads', label: 'Reads' },
  { value: 'booking', label: 'Booking' },
  { value: 'both', label: 'Both' },
];

/**
 * The six failure scenarios and the presets. Every change is saved in this browser at once
 * and reaches the marketplace in every open tab.
 */
export function ScenarioControls() {
  const config = useFaultConfig();
  const s = config.settings;
  const scopeIds = useFieldIds();
  const update = <K extends FaultScenario>(id: K, patch: Partial<FaultSettings[K]>) =>
    saveFaultConfig({ ...config, settings: { ...s, [id]: { ...s[id], ...patch } } });
  const anyOn = (Object.values(s) as { enabled: boolean }[]).some((x) => x.enabled);
  const activePreset = FAULT_PRESETS.find((preset) => {
    const applied = applyPreset(s, preset.patch);
    return JSON.stringify(applied) === JSON.stringify(s);
  });

  return (
    <section
      aria-labelledby="scenarios-heading"
      className="rounded-panel border border-rule bg-paper p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="scenarios-heading" className="display-tight text-2xl text-ink">
            Failure scenarios
          </h3>
          <p className="mt-1 text-sm text-slate">
            Injected into this browser&rsquo;s calls to the simulated backend, in every tab.
          </p>
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink">Presets</legend>
        <ul className="mt-2 space-y-2">
          {FAULT_PRESETS.map((preset) => {
            const on = activePreset?.id === preset.id && anyOn;
            return (
              <li key={preset.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    saveFaultConfig({ ...config, settings: applyPreset(s, preset.patch) })
                  }
                  className={cx(
                    'block w-full rounded-control border px-3 py-2 text-left transition-colors',
                    on
                      ? 'border-canal bg-canal-tint'
                      : 'border-rule bg-paper hover:border-control hover:bg-mist',
                  )}
                >
                  <span className="flex items-center justify-between gap-2 text-sm font-medium text-ink">
                    {preset.label}
                    {on ? <span className="text-xs font-semibold text-canal">On</span> : null}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate">{preset.description}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <h4 className="mt-5 text-sm font-medium text-ink">Scenarios</h4>
      <ul className="mt-1 divide-y divide-rule">
        <Scenario
          id="latency"
          enabled={s.latency.enabled}
          description="Each call waits longer before it is sent."
          onToggle={(enabled) => update('latency', { enabled })}
        >
          <NumberInput
            label="Added delay"
            value={s.latency.addMs}
            min={0}
            max={10_000}
            suffix="ms"
            onChange={(addMs) => update('latency', { addMs })}
          />
          <NumberInput
            label="Jitter, plus or minus"
            value={s.latency.jitterMs}
            min={0}
            max={5_000}
            suffix="ms"
            onChange={(jitterMs) => update('latency', { jitterMs })}
          />
        </Scenario>
        <Scenario
          id="cache-miss"
          enabled={s['cache-miss'].enabled}
          description="Search and stay details skip the cache, so every read pays the full backend time."
          onToggle={(enabled) => update('cache-miss', { enabled })}
        />
        <Scenario
          id="outage"
          enabled={s.outage.enabled}
          description="Every marketplace and reservation call fails as unavailable."
          onToggle={(enabled) => update('outage', { enabled })}
        />
        <Scenario
          id="partial"
          enabled={s.partial.enabled}
          description="Reviews and availability fail at these rates; search keeps working."
          onToggle={(enabled) => update('partial', { enabled })}
        >
          <NumberInput
            label="Reviews fail"
            value={Math.round(s.partial.reviewsRate * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(v) => update('partial', { reviewsRate: v / 100 })}
          />
          <NumberInput
            label="Availability fails"
            value={Math.round(s.partial.availabilityRate * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(v) => update('partial', { availabilityRate: v / 100 })}
          />
        </Scenario>
        <Scenario
          id="timeout"
          enabled={s.timeout.enabled}
          description="Calls get no answer before their deadline. A reservation is still saved; only its answer is lost."
          onToggle={(enabled) => update('timeout', { enabled })}
        >
          <NumberInput
            label="Share of calls"
            value={Math.round(s.timeout.rate * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(v) => update('timeout', { rate: v / 100 })}
          />
          <div>
            <label htmlFor={scopeIds.control} className="mb-1 block text-xs text-slate">
              Affects
            </label>
            <select
              id={scopeIds.control}
              value={s.timeout.scope}
              onChange={(event) => update('timeout', { scope: event.target.value as TimeoutScope })}
              className="block min-h-9 w-full rounded-control border border-control bg-paper px-2 text-base text-ink hover:border-ink"
            >
              {SCOPES.map((scope) => (
                <option key={scope.value} value={scope.value}>
                  {scope.label}
                </option>
              ))}
            </select>
          </div>
        </Scenario>
        <Scenario
          id="conflict"
          enabled={s.conflict.enabled}
          description="Reservation attempts lose a race for the last room at this rate."
          onToggle={(enabled) => update('conflict', { enabled })}
        >
          <NumberInput
            label="Share of attempts"
            value={Math.round(s.conflict.rate * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(v) => update('conflict', { rate: v / 100 })}
          />
        </Scenario>
      </ul>

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)_7rem] items-end gap-3 border-t border-rule pt-4">
        <p className="text-xs text-slate">
          Random draws (jitter and every rate) come from this seed, so a sequence of calls fails the
          same way each time.
        </p>
        <NumberInput
          label="Seed"
          value={config.seed}
          min={0}
          max={999_999}
          suffix=""
          onChange={(seed) => saveFaultConfig({ ...config, seed })}
        />
      </div>
      <Button
        className="mt-4"
        variant="secondary"
        fullWidth
        aria-disabled={!anyOn || undefined}
        onClick={() => {
          if (anyOn) saveFaultConfig({ ...config, settings: allOff(s) });
        }}
      >
        Turn all off
      </Button>
    </section>
  );
}
