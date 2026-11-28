import { LinkButton } from '@stopover/ui';
import Link from 'next/link';
import { routes } from '@/lib/routes';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="display-tight text-4xl text-ink">This page does not exist</h1>
      <p className="mt-2 text-slate">
        The link may be mistyped, or the stay may not be part of this demo&apos;s catalog.
      </p>
      <LinkButton as={Link} href={routes.search()} className="mt-6">
        Search stays
      </LinkButton>
    </div>
  );
}
