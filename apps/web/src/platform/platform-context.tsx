'use client';

import type { ServiceContainer } from '@stopover/contracts';
import { createContext, use, useState, type ReactNode } from 'react';
import { readAppConfig } from './config';
import { createPlatform, type Platform } from './container';
import { ExperimentProvider } from './experiments';

const PlatformContext = createContext<Platform | null>(null);

/**
 * Creates the platform (services for the build's mode) once per page load and provides it, with
 * the experiment context (definitions load only when a page first reads a flag).
 * Creating it is cheap and side-effect free: storage and data load on the first call.
 */
export function PlatformProvider({
  children,
  platform,
}: {
  children: ReactNode;
  /** Inject a ready-made platform (tests). */
  platform?: Platform;
}) {
  const [value] = useState(() => platform ?? createPlatform(readAppConfig()));
  return (
    <PlatformContext value={value}>
      <ExperimentProvider services={value.services}>{children}</ExperimentProvider>
    </PlatformContext>
  );
}

export function usePlatform(): Platform {
  const platform = use(PlatformContext);
  if (!platform) throw new Error('usePlatform must be used inside <PlatformProvider>');
  return platform;
}

export function useServices(): ServiceContainer {
  return usePlatform().services;
}
