import { BRAND } from '@stopover/contracts';
import { readAppConfig } from '@/platform/config';
import { BrandWordmark } from './brand-mark';

export function SiteFooter() {
  const { mode } = readAppConfig();
  return (
    <footer className="mt-16 border-t-2 border-brand-sky bg-paper">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-9 text-sm text-slate sm:grid-cols-2 sm:px-6 lg:px-8">
        <div>
          <BrandWordmark alt={BRAND.name} className="h-auto w-30" />
          <p className="mt-3 max-w-[48ch]">{BRAND.disclaimer}</p>
        </div>
        <div className="space-y-1 sm:text-right">
          <p>
            Stays, rooms, prices and reviews are synthetic, generated from a fixed seed. City and
            neighbourhood names are real.
          </p>
          <p>
            Room photos are Unsplash stock images, credited on each stay page; they do not show the
            properties. Building drawings are original illustrations.
          </p>
          <p>
            {mode === 'local'
              ? 'The local API stores reservations.'
              : 'Reservations stay in this browser.'}{' '}
            No accounts, no personal data, no payments.
          </p>
        </div>
      </div>
    </footer>
  );
}
