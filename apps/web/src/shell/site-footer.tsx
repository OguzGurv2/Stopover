import { BRAND } from '@stopover/contracts';
import { readAppConfig } from '@/platform/config';

export function SiteFooter() {
  const { mode } = readAppConfig();
  return (
    <footer className="mt-16 border-t border-rule bg-paper">
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 text-sm text-slate sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:px-6">
        <div>
          <p className="display-tight text-xl text-ink">{BRAND.name}</p>
          <p className="mt-1 max-w-[48ch]">{BRAND.disclaimer}</p>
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
