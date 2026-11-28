'use client';

import { Badge, cx } from '@stopover/ui';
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
                'inline-flex min-h-11 items-center rounded-control px-3 text-base font-medium',
                current
                  ? 'text-ink underline decoration-canal decoration-[3px] underline-offset-[10px]'
                  : 'text-slate hover:text-ink',
              )}
            >
              {link.label}
            </Link>
          </li>
        );
      })}
      <li className="hidden sm:block">
        {/* Reserved for the engineering dashboards (experiments, reliability). */}
        <span className="inline-flex min-h-11 items-center gap-2 px-3 text-base text-slate">
          Engineering
          <Badge>Soon</Badge>
        </span>
      </li>
    </ul>
  );
}
