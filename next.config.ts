import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['pg-boss', 'handlebars'],
  devIndicators: { position: 'bottom-right' },
}

export default nextConfig
