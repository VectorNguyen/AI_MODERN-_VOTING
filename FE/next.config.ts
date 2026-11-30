import type { NextConfig } from "next";

const beInternalUrl = process.env.BE_INTERNAL_URL || "http://127.0.0.1:4000";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${beInternalUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
