import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BRAND } from '@stopover/contracts';
import './globals.css';

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
