'use client';

import { formatCount, impliedConversion } from '@stopover/experimentation';
import { Button, cx, FieldError, useFieldIds } from '@stopover/ui';
import { useState, type ReactNode } from 'react';
import { ArmKey } from '../components/parts';
import {
  DEFAULT_SETTINGS,
  VISITOR_RANGE,
  type SimulatorSettings,
  type StepPercents,
} from './settings';

const inputClass =
  'block w-full min-h-10 rounded-control border border-control bg-paper px-2.5 text-base text-ink tabular hover:border-ink aria-invalid:border-2 aria-invalid:border-critical';

/** A percentage with up to one decimal, 0–max. Keeps what the user typed until it is valid. */
function PercentInput({
  label,
  value,
  onChange,
  max = 100,
  hideLabel = false,
  suffix = '%',
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  max?: number;
  hideLabel?: boolean;
  suffix?: string;
}) {
  const ids = useFieldIds();
  const [text, setText] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  // When the value changes from outside (reset), show it; keep partial typing otherwise.
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    if (Number(text) !== value) {
      setText(String(value));
      setError(null);
    }
  }
  return (
    <div>
      <label
        htmlFor={ids.control}
        className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-medium text-ink'}
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={ids.control}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          onChange={(event) => {
            const next = event.target.value.replace(',', '.');
            setText(next);
            const parsed = Number(next);
            if (next.trim() === '' || !Number.isFinite(parsed) || parsed < 0 || parsed > max) {
              setError(`Enter 0 to ${max}`);
              return;
            }
            setError(null);
            onChange(Math.round(parsed * 10) / 10);
          }}
          className={cx(inputClass, 'pr-7')}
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

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
  hint?: ReactNode;
}) {
  const ids = useFieldIds();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={ids.control} className="text-sm font-medium text-ink">
          {label}
        </label>
        <output htmlFor={ids.control} className="text-sm font-semibold text-ink tabular">
          {display}
        </output>
      </div>
      {hint ? (
        <p id={ids.hint} className="text-xs text-slate">
          {hint}
        </p>
      ) : null}
      <input
        id={ids.control}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={display}
        aria-describedby={hint ? ids.hint : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 block h-8 w-full cursor-pointer accent-canal"
      />
    </div>
  );
}

const STEP_ROWS: { key: keyof StepPercents; label: string; hint: string }[] = [
  { key: 'search', label: 'Searches again', hint: 'of exposed' },
  { key: 'view', label: 'Opens a stay', hint: 'of those' },
  { key: 'reserve', label: 'Reserves', hint: 'of those' },
  { key: 'cancel', label: 'Cancels', hint: 'of those' },
];

const ARMS = [
  { side: 'control', letter: 'A', name: 'Standard' },
  { side: 'treatment', letter: 'B', name: 'Total-first' },
] as const;

export function SimulatorControls({
  settings,
  onChange,
}: {
  settings: SimulatorSettings;
  onChange: (next: SimulatorSettings) => void;
}) {
  const set = <K extends keyof SimulatorSettings>(key: K, value: SimulatorSettings[K]) =>
    onChange({ ...settings, [key]: value });
  const setStep = (side: 'control' | 'treatment', key: keyof StepPercents, value: number) =>
    onChange({ ...settings, [side]: { ...settings[side], [key]: value } });
  const [seedText, setSeedText] = useState(String(settings.seed));
  const [syncedSeed, setSyncedSeed] = useState(settings.seed);
  if (syncedSeed !== settings.seed) {
    setSyncedSeed(settings.seed);
    setSeedText(String(settings.seed));
  }
  const seedIds = useFieldIds();

  return (
    <form
      aria-label="Simulator settings"
      className="grid gap-x-10 gap-y-6 md:grid-cols-2 lg:grid-cols-1"
      onSubmit={(event) => event.preventDefault()}
    >
      <fieldset className="space-y-4">
        <legend className="display-tight mb-1 text-xl text-ink">Traffic</legend>
        <div>
          <label htmlFor={seedIds.control} className="mb-1 block text-sm font-medium text-ink">
            Seed
          </label>
          <p id={seedIds.hint} className="mb-1.5 text-xs text-slate">
            The same seed and settings always produce the same run.
          </p>
          <div className="flex gap-2">
            <input
              id={seedIds.control}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={seedText}
              aria-describedby={seedIds.hint}
              onChange={(event) => {
                const digits = event.target.value.replace(/[^\d]/g, '').slice(0, 9);
                setSeedText(digits);
                if (digits !== '') set('seed', Number(digits));
              }}
              className={cx(inputClass, 'min-w-0 flex-1')}
            />
            <Button
              variant="secondary"
              size="sm"
              className="min-h-10"
              onClick={() => set('seed', (settings.seed * 48_271 + 1) % 2_147_483_647)}
            >
              Next seed
            </Button>
          </div>
        </div>
        <Slider
          label="Visitors"
          value={settings.visitors}
          min={VISITOR_RANGE.min}
          max={VISITOR_RANGE.max}
          step={VISITOR_RANGE.step}
          display={formatCount(settings.visitors)}
          hint="Who reach the search results during the 14-day run."
          onChange={(v) => set('visitors', v)}
        />
        <Slider
          label="Traffic allocation"
          value={settings.allocationPct}
          min={1}
          max={100}
          step={1}
          display={`${settings.allocationPct}%`}
          hint="Share of visitors in the experiment."
          onChange={(v) => set('allocationPct', v)}
        />
        <Slider
          label="Split, share in B"
          value={settings.treatmentSharePct}
          min={10}
          max={90}
          step={5}
          display={`${100 - settings.treatmentSharePct}% A, ${settings.treatmentSharePct}% B`}
          onChange={(v) => set('treatmentSharePct', v)}
        />
      </fieldset>

      <fieldset>
        <legend className="display-tight mb-1 text-xl text-ink">Hypothetical behaviour</legend>
        <p className="mb-3 text-xs text-slate">
          Each step is a probability given the step before. Not measured from anything.
        </p>
        <table className="w-full table-fixed border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-[42%] pb-1.5 text-left font-medium text-slate">
                <span className="sr-only">Step</span>
              </th>
              {ARMS.map((arm, index) => (
                <th key={arm.side} scope="col" className="pb-1.5 text-left font-medium">
                  <ArmKey
                    variant={{ letter: arm.letter, variant: { name: arm.name } }}
                    index={index}
                    short
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {STEP_ROWS.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="py-1 pr-2 text-left align-middle font-normal text-ink">
                  {row.label}
                  <span className="block text-xs text-slate">{row.hint}</span>
                </th>
                {ARMS.map((arm) => (
                  <td key={arm.side} className="py-1 pr-1.5 last:pr-0">
                    <PercentInput
                      hideLabel
                      label={`${arm.letter}: ${row.label.toLowerCase()} (${row.hint})`}
                      value={settings[arm.side][row.key]}
                      onChange={(v) => setStep(arm.side, row.key, v)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th
                scope="row"
                className="pt-2 pr-2 text-left align-top text-xs font-medium text-slate"
              >
                Implied reservation rate
              </th>
              {ARMS.map((arm) => (
                <td key={arm.side} className="pt-2 text-sm font-semibold text-ink tabular">
                  {(impliedConversion(settings[arm.side]) / 10_000).toFixed(2)}%
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="display-tight mb-1 text-xl text-ink">Data problems</legend>
        <p className="text-xs text-slate">Inject faults and watch the checks catch them.</p>
        <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-1">
          <PercentInput
            label="B exposures lost"
            max={50}
            value={settings.lostTreatmentExposuresPct}
            onChange={(v) => set('lostTreatmentExposuresPct', v)}
          />
          <PercentInput
            label="Events delivered twice"
            max={50}
            value={settings.duplicatePct}
            onChange={(v) => set('duplicatePct', v)}
          />
          <PercentInput
            label="Participants shown both designs"
            max={50}
            value={settings.crossoverPct}
            onChange={(v) => set('crossoverPct', v)}
          />
        </div>
      </fieldset>

      <div className="md:self-end lg:self-auto">
        <Button variant="quiet" size="sm" onClick={() => onChange(DEFAULT_SETTINGS)}>
          Reset to defaults
        </Button>
      </div>
    </form>
  );
}
