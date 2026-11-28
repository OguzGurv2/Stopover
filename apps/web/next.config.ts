import type { NextConfig } from 'next';

/** GitHub Pages serves project sites under /<repo>; set NEXT_PUBLIC_BASE_PATH=/<repo> there. */
function normaliseBasePath(raw: string | undefined): string | undefined {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (trimmed === '') return undefined;
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

const nextConfig: NextConfig = {
  // Static export: the public demo is plain files with no server, functions or database.
  output: 'export',
  basePath: normaliseBasePath(process.env.NEXT_PUBLIC_BASE_PATH),
  // /route/index.html works on every static host, including GitHub Pages.
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
};

export default nextConfig;
