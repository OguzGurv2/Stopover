import {
  ServiceError,
  setExperimentStatusInputSchema,
  type ExperimentDefinition,
  type ExperimentService,
  type ExperimentStatusInfo,
} from '@stopover/contracts';
import { EXPERIMENTS, transitionExperiment } from '@stopover/experimentation';
import type { Clock } from '../clock';
import type { DemoStore } from './store';

export interface DemoExperimentDeps {
  clock: Clock;
  store: () => Promise<DemoStore>;
  definitions?: readonly ExperimentDefinition[];
}

function statusOf(definition: ExperimentDefinition): ExperimentStatusInfo {
  return {
    key: definition.key,
    status: definition.status,
    startedAt: definition.startedAt,
    stoppedAt: definition.stoppedAt,
  };
}

function notFound(key: string): ServiceError {
  return new ServiceError('NOT_FOUND', `No experiment "${key}"`, { details: { key } });
}

/**
 * The demo's experiment service. Definitions come from the static config in
 * `@stopover/experimentation`; start and stop are overrides kept in this browser's IndexedDB and
 * nowhere else (the dashboard says so). A separate lazy chunk from the catalog: reading an
 * experiment's status must not download the stay data.
 *
 * Lifecycle: draft → running → stopped. Starting a stopped experiment begins a new run with a new
 * `startedAt`; the analysis then counts only that run. Going back to draft is not possible once
 * started: a changed experiment is a new experiment (new key or salt) in the config.
 */
export function createDemoExperimentService({
  clock,
  store,
  definitions = EXPERIMENTS,
}: DemoExperimentDeps): ExperimentService {
  const withOverrides = async (): Promise<ExperimentDefinition[]> => {
    const overrides = new Map(
      (await (await store()).listExperimentStatuses()).map((o) => [o.key, o]),
    );
    return definitions.map((definition) => {
      const override = overrides.get(definition.key);
      return override
        ? {
            ...definition,
            status: override.status,
            startedAt: override.startedAt,
            stoppedAt: override.stoppedAt,
          }
        : definition;
    });
  };
  const find = async (key: string) => {
    const definition = (await withOverrides()).find((d) => d.key === key);
    if (!definition) throw notFound(key);
    return definition;
  };

  return {
    listExperiments: () => withOverrides(),
    getExperimentStatus: async (key) => statusOf(await find(key)),
    setExperimentStatus: async (input) => {
      const parsed = setExperimentStatusInputSchema.safeParse(input);
      if (!parsed.success) throw ServiceError.fromZodError(parsed.error);
      const current = statusOf(await find(parsed.data.key));
      const next = transitionExperiment(current, parsed.data.status, clock.now().toISOString());
      if (next !== current) await (await store()).putExperimentStatus(next);
      return next;
    },
  };
}
