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
  // Room photos come from Unsplash's imgix CDN; this loader builds its resize URLs, so the
  // static export needs no image optimisation server.
  images: {
    loader: 'custom',
    loaderFile: './src/features/marketplace/media/unsplash-loader.ts',
    deviceSizes: [640, 828, 1080, 1280, 1600],
    imageSizes: [96, 128, 192, 256, 384, 480],
  },
  reactStrictMode: true,
};

export default nextConfig;
