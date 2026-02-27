import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // standalone only for Docker/self-host — Vercel handles its own output
  ...(process.env.VERCEL ? {} : { output: "standalone" }),
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
