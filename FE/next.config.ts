import type { NextConfig } from "next";

const rawBackendUrl = (process.env.BACKEND_URL || process.env.BE_INTERNAL_URL || "").trim();
const backendUrl = rawBackendUrl.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  async rewrites() {
    // When BACKEND_URL is set (local BE/ or Render/Docker), proxy /api/* to BE/.
    // When unset (100% standalone Vercel deploy), built-in Next.js API routes + Vercel Blob handle /api/*.
    if (!backendUrl) return [];
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
