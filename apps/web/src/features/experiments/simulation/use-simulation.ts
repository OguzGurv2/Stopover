'use client';

import type { ExperimentDefinition } from '@stopover/contracts';
import { peekingFalsePositiveRate, type PeekingSimulationResult } from '@stopover/experimentation';
import { useEffect, useMemo, useState } from 'react';
import { runSimulation, type SimulatedRun, type SimulatorSettings } from './settings';

/** Settings settle this long after the last change before the run is recomputed. */
const SETTLE_MS = 160;

/**
 * Runs the simulator for `settings`. A run of the default size takes about 190–290 ms on the main
 * thread in desktop Chrome (measured on the development machine), so while a slider moves the
 * controls update at once and the run follows when the value settles; the previous result stays
 * on screen, marked as updating, in the meantime.
 */
export function useSimulation(
  definition: ExperimentDefinition,
  settings: SimulatorSettings,
): { run: SimulatedRun; updating: boolean } {
  const [committed, setCommitted] = useState(settings);
  useEffect(() => {
    if (committed === settings) return;
    const timer = setTimeout(() => setCommitted(settings), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settings, committed]);
  const run = useMemo(() => runSimulation(definition, committed), [definition, committed]);
  return { run, updating: committed !== settings };
}

export const PEEKING_RUNS = 400;
export const PEEKING_LOOKS = 20;
export const PEEKING_SEED = 1;

/**
 * The false-positive rate of "peek and stop" for A/A tests of the planned size at the planned
 * baseline. Independent of the simulator controls, so it is computed once, after first paint.
 */
export function usePeekingRate(definition: ExperimentDefinition): PeekingSimulationResult | null {
  const [result, setResult] = useState<PeekingSimulationResult | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      setResult(
        peekingFalsePositiveRate({
          seed: PEEKING_SEED,
          runs: PEEKING_RUNS,
          participants: definition.plan.sampleSizePerVariant * definition.variants.length,
          rate: definition.plan.baselineRate,
          looks: PEEKING_LOOKS,
          alpha: definition.plan.alpha,
        }),
      );
    }, 50);
    return () => clearTimeout(timer);
  }, [definition]);
  return result;
}
