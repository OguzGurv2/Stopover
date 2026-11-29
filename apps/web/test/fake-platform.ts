import { ServiceError, type ServiceContainer } from '@stopover/contracts';
import { vi } from 'vitest';
import type { Platform } from '@/platform';

const unused = () => Promise.reject(new ServiceError('INTERNAL', 'not used in this test'));

/** A platform whose services are vi.fn() stubs; override the ones a test needs. */
export function fakePlatform(overrides: {
  marketplace?: Partial<ServiceContainer['marketplace']>;
  reservations?: Partial<ServiceContainer['reservations']>;
  events?: Partial<ServiceContainer['events']>;
  experiments?: Partial<ServiceContainer['experiments']>;
  metrics?: Partial<ServiceContainer['metrics']>;
}): Platform {
  const services: ServiceContainer = {
    marketplace: {
      searchStays: vi.fn(unused),
      getStay: vi.fn(unused),
      checkAvailability: vi.fn(unused),
      ...overrides.marketplace,
    },
    reservations: {
      createReservation: vi.fn(unused),
      cancelReservation: vi.fn(unused),
      listReservations: vi.fn(unused),
      ...overrides.reservations,
    },
    events: {
      track: vi.fn(() => Promise.resolve({ accepted: 1, duplicates: 0 })),
      list: vi.fn(() => Promise.resolve([])),
      ...overrides.events,
    },
    experiments: {
      listExperiments: vi.fn(() => Promise.resolve([])),
      getExperimentStatus: vi.fn(unused),
      setExperimentStatus: vi.fn(unused),
      ...overrides.experiments,
    },
    metrics: {
      getReliabilitySnapshot: vi.fn(unused),
      clearMeasurements: vi.fn(() => Promise.resolve()),
      ...overrides.metrics,
    },
  };
  return { mode: 'demo', services, storageKind: () => Promise.resolve('memory') };
}
