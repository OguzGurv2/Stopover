'use client';

import { usePathname } from 'next/navigation';
import { lazy, Suspense, useState } from 'react';
import { routes } from '@/lib/routes';
import { useActiveFaults } from '@/platform';

const FaultBanner = lazy(() => import('./fault-banner'));

/**
 * Shows the failure-simulation banner on every page while a scenario is on in this browser
 * (switched on in any tab). The banner's code loads only then. The reliability dashboard has
 * its own controls, so it does not repeat the banner.
 */
export function FaultBannerGate() {
  const active = useActiveFaults();
  const pathname = usePathname();
  const [wasActive, setWasActive] = useState(false);
  const on = active.length > 0;
  if (on !== wasActive) setWasActive(on);
  const hidden = pathname.startsWith(routes.reliability());
  return (
    <>
      {on && !hidden ? (
        <Suspense fallback={null}>
          <FaultBanner active={active} />
        </Suspense>
      ) : null}
      <p role="status" className="sr-only">
        {wasActive && !on ? 'Failure simulation is off.' : ''}
      </p>
    </>
  );
}
