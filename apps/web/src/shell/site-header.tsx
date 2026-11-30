import { BRAND } from '@stopover/contracts';
import Link from 'next/link';
import { routes } from '@/lib/routes';
import { BrandWordmark } from './brand-mark';
import { NavLinks } from './nav-links';

export function SiteHeader() {
  return (
    <header className="border-b border-rule/80 bg-paper">
      <p className="bg-canal-tint px-4 py-1.5 text-center text-xs font-medium text-ink">
        Portfolio demo · No real bookings
      </p>
      <div className="mx-auto flex min-h-15 max-w-7xl flex-wrap items-center justify-between gap-x-2 px-4 py-1 sm:min-h-18 sm:px-6 lg:px-8">
        <Link
          href={routes.search()}
          className="inline-flex min-h-11 items-center rounded-control"
          aria-label={`${BRAND.name}, search stays`}
        >
          <BrandWordmark alt="" className="h-auto w-[6.65rem] min-[370px]:w-29 sm:w-36" />
        </Link>
        <nav aria-label="Main">
          <NavLinks />
        </nav>
      </div>
    </header>
  );
}
