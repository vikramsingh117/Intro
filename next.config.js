/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Performance optimizations
  compress: true,
  poweredByHeader: false,
  trailingSlash: false,

  // CDN & caching headers
  async headers() {
    const assetCache = (value) => [{ key: 'Cache-Control', value }];
    return [
      {
        source: '/_next/static/:path*',
        headers: assetCache('public, max-age=31536000, immutable'),
      },
      {
        source: '/fonts/:path*',
        headers: assetCache('public, max-age=31536000, immutable'),
      },
      ...['/models/:path*', '/images/:path*', '/audio/:path*', '/videos/:path*'].map((source) => ({
        source,
        headers: assetCache('public, max-age=604800, stale-while-revalidate=2592000'),
      })),
    ];
  },
};

module.exports = nextConfig;
