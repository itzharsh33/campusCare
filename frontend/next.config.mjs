const config = {
  poweredByHeader: false,
  experimental: { cpus: 2 },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.BACKEND_API_URL || 'http://127.0.0.1:4000'}/api/:path*`,
      },
    ]
  },
}
export default config
