'use client';

import { cx } from '@stopover/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';

const LINKS = [
  {
    href: routes.search(),
    label: 'Stays',
    match: (p: string) => p === '/' || p.startsWith('/stays/'),
  },
  { href: routes.trips(), label: 'Trips', match: (p: string) => p.startsWith('/trips') },
  {
    href: routes.engineering(),
    label: 'Engineering',
    match: (p: string) => p.startsWith('/engineering'),
  },
] as const;

export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul className="flex items-center gap-1 sm:gap-2">
      {LINKS.map((link) => {
        const current = link.match(pathname);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold transition-colors sm:px-4 sm:text-base',
                current
                  ? 'bg-canal-tint text-canal-strong'
                  : 'text-slate hover:bg-mist hover:text-canal-strong',
              )}
            >
              {link.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
