import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Tab pages lived under /invoices before memos existed; old links and notifications point there.
  redirects: async () => [{ source: '/invoices/:path*', destination: '/tabs/:path*', permanent: true }],
}

export default nextConfig
