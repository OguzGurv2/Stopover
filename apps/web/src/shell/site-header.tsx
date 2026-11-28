import { BRAND } from '@stopover/contracts';
import Link from 'next/link';
import { routes } from '@/lib/routes';
import { BrandMark } from './brand-mark';
import { NavLinks } from './nav-links';

export function SiteHeader() {
  return (
    <header className="border-b border-rule bg-paper">
      <p className="bg-ink px-4 py-1.5 text-center text-xs text-white sm:text-sm">
        {BRAND.disclaimer}
      </p>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-2 sm:px-6">
        <Link
          href={routes.search()}
          className="inline-flex min-h-11 items-center gap-2 text-ink"
          aria-label={`${BRAND.name}, search stays`}
        >
          <BrandMark className="text-canal" />
          <span className="display-tight text-[1.75rem] leading-none tracking-[0.01em]">
            {BRAND.name}
          </span>
        </Link>
        <nav aria-label="Main">
          <NavLinks />
        </nav>
      </div>
    </header>
  );
}
