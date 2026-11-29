import type { ServiceInterceptor } from '../container';
import { policyFor } from '../operations';
import type { Injector } from './inject';
import { activeScenarios, faultsRaw } from './state';

/**
 * The always-loaded half of fault injection: one localStorage read (cached) per measured call.
 * When nothing is switched on, the call goes straight through and the injection code is never
 * downloaded. If that chunk cannot be loaded, calls go through unchanged.
 */
export function createFaultInterceptor(
  loadInjector: () => Promise<Injector> = () =>
    import('./inject').then((module) => module.createInjector()),
): ServiceInterceptor {
  let injector: Promise<Injector | null> | null = null;
  return async (call, proceed) => {
    const policy = policyFor(call.service, call.method);
    if (!policy) return proceed();
    const raw = faultsRaw();
    const active = activeScenarios(raw);
    if (raw === null || active.length === 0) return proceed();
    call.context.faults = active;
    const loaded = await (injector ??= loadInjector().catch(() => {
      injector = null;
      return null;
    }));
    return loaded ? loaded.inject(call, policy, raw, proceed) : proceed();
  };
}
