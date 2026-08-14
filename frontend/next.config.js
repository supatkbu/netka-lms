/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  async rewrites() {
    return {
      // fallback rewrites run after Next.js's own routes (including the
      // app/api/auth/[...nextauth] catch-all) are checked, so NextAuth
      // always handles /api/auth/* itself instead of this proxying it to
      // the NestJS backend, which has no such routes.
      fallback: [
        {
          // Proxy remaining API calls to the NestJS backend during local dev
          // e.g. fetch('/api/enrollments') -> http://backend:4000/enrollments
          source: "/api/:path*",
          destination: `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/:path*`,
        },
      ],
    };
  },
};

module.exports = nextConfig;
