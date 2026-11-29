import type { ExperimentDefinition } from '@stopover/contracts';
import {
  analyseExperiment,
  cumulativeLooks,
  simulate,
  type CumulativeView,
  type ExperimentAnalysis,
  type SimulationConfig,
  type SimulationResult,
  type StepProbabilities,
} from '@stopover/experimentation';

/** Step probabilities as the controls show them: percentages. */
export interface StepPercents {
  search: number;
  view: number;
  reserve: number;
  cancel: number;
}

export interface SimulatorSettings {
  seed: number;
  visitors: number;
  /** Share of visitors in the experiment, 1–100 %. */
  allocationPct: number;
  /** B's share of enrolled participants, 10–90 %. */
  treatmentSharePct: number;
  control: StepPercents;
  treatment: StepPercents;
  /** Share of B participants whose exposure is never logged (injects an SRM). */
  lostTreatmentExposuresPct: number;
  /** Share of events delivered twice. */
  duplicatePct: number;
  /** Share of participants also exposed to the other variant. */
  crossoverPct: number;
}

export const VISITOR_RANGE = { min: 200, max: 50_000, step: 200 } as const;

/**
 * Defaults: A converts at 60 % × 50 % × 13.4 % ≈ 4.0 % (the plan's baseline); B at
 * 60 % × 52 % × 15.5 % ≈ 4.8 %, a true lift equal to the plan's minimum detectable effect.
 * 21 000 visitors at 100 % allocation gives each arm about 10 500 participants, just over the
 * planned 10 317. These are hypothetical probabilities, not measurements.
 */
export const DEFAULT_SETTINGS: SimulatorSettings = {
  seed: 2026,
  visitors: 21_000,
  allocationPct: 100,
  treatmentSharePct: 50,
  control: { search: 60, view: 50, reserve: 13.4, cancel: 15 },
  treatment: { search: 60, view: 52, reserve: 15.5, cancel: 16 },
  lostTreatmentExposuresPct: 0,
  duplicatePct: 0,
  crossoverPct: 0,
};

function toProbabilities(p: StepPercents): StepProbabilities {
  return {
    search: p.search / 100,
    view: p.view / 100,
    reserve: p.reserve / 100,
    cancel: p.cancel / 100,
  };
}

export function toSimulationConfig(
  definition: ExperimentDefinition,
  settings: SimulatorSettings,
): SimulationConfig {
  const control = definition.variants.find((v) => v.isControl)!;
  const treatment = definition.variants.find((v) => !v.isControl)!;
  const treatmentBps = Math.round(settings.treatmentSharePct * 100);
  return {
    seed: settings.seed,
    visitors: settings.visitors,
    trafficAllocationBps: Math.round(settings.allocationPct * 100),
    weightsBps: { [control.key]: 10_000 - treatmentBps, [treatment.key]: treatmentBps },
    probabilities: {
      [control.key]: toProbabilities(settings.control),
      [treatment.key]: toProbabilities(settings.treatment),
    },
    lostExposures:
      settings.lostTreatmentExposuresPct > 0
        ? { variantKey: treatment.key, share: settings.lostTreatmentExposuresPct / 100 }
        : null,
    duplicateShare: settings.duplicatePct / 100,
    crossoverShare: settings.crossoverPct / 100,
  };
}

export interface SimulatedRun {
  settings: SimulatorSettings;
  result: SimulationResult;
  analysis: ExperimentAnalysis;
  looks: CumulativeView;
}

/**
 * Simulate and analyse. The simulator's events are typed `ProductEvent`s built by our own code
 * (a package test checks every one against the schema), so per-event schema validation is
 * skipped here to keep recomputation fast; demo interactions are always validated.
 */
export function runSimulation(
  definition: ExperimentDefinition,
  settings: SimulatorSettings,
): SimulatedRun {
  const result = simulate(definition, toSimulationConfig(definition, settings));
  const analysis = analyseExperiment(result.definition, result.events, {
    source: 'simulated',
    validate: false,
  });
  const looks = cumulativeLooks(
    result.definition,
    analysis.participants,
    result.definition.metrics.primary,
    40,
  );
  return { settings, result, analysis, looks };
}
