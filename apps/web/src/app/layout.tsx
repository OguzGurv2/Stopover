import { BRAND } from '@stopover/contracts';
import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { PlatformProvider } from '@/platform';
import { FaultBannerGate } from '@/shell/fault-banner-gate';
import { SiteFooter } from '@/shell/site-footer';
import { SiteHeader } from '@/shell/site-header';
import './globals.css';

/** Self-hosted at build time: no request to a font service at runtime. Licences in ./fonts. */
const textFace = localFont({
  src: './fonts/atkinson-hyperlegible-next-latin-wght.woff2',
  weight: '200 800',
  style: 'normal',
  variable: '--font-text-face',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', 'sans-serif'],
});

const displayFace = localFont({
  src: [{ path: './fonts/barlow-condensed-latin-600.woff2', weight: '600', style: 'normal' }],
  variable: '--font-display-face',
  display: 'swap',
  fallback: ['Arial Narrow', 'ui-sans-serif', 'sans-serif'],
});

export const metadata: Metadata = {
  title: {
    default: `${BRAND.name}: short stays, full price up front`,
    template: `%s | ${BRAND.name}`,
  },
  description: `${BRAND.tagline} ${BRAND.disclaimer}`,
};

export const viewport: Viewport = {
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className={`${textFace.variable} ${displayFace.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-paper focus:px-4 focus:py-2 focus:text-canal"
        >
          Skip to content
        </a>
        <PlatformProvider>
          <SiteHeader />
          <FaultBannerGate />
          <main id="main" className="flex-1">
            {children}
          </main>
          <SiteFooter />
        </PlatformProvider>
      </body>
    </html>
  );
}
