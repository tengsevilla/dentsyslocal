import type { NextConfig } from "next";

/**
 * Build-time only.
 *
 * The app itself no longer takes the API address from here — it derives it at
 * runtime from the host the page was served on (src/lib/api/baseUrl.ts). This
 * constant exists purely for the two settings below, which have to be baked
 * into the build and cannot ask the browser anything.
 */
const API_HOST = process.env.NEXT_PUBLIC_API_URL
  ? new URL(process.env.NEXT_PUBLIC_API_URL).hostname
  : "192.168.0.12";

const nextConfig: NextConfig = {
  cacheComponents: true,

  /**
   * The dev indicator defaults to bottom-left, which sits directly on top of
   * the sidebar's user block and Sign out button and swallows clicks there.
   */
  devIndicators: { position: "bottom-right" },

  /**
   * Dev only — `next start` ignores this, and the clinic runs a production
   * build. Dev binds 0.0.0.0 so a tablet on the wifi can reach it, and Next
   * blocks cross-origin dev requests unless the origin is listed. A different
   * dev machine needs its own address added here.
   */
  allowedDevOrigins: [
    "localhost",
    "localhost:3000",
    "127.0.0.1",
    "127.0.0.1:3000",
    API_HOST,
    `${API_HOST}:3000`,
  ],

  /**
   * Configured for completeness, but effectively unused: patient images are
   * behind an authenticated route and `next/image` cannot attach an
   * Authorization header, so they go through `AuthImage` instead.
   */
  images: {
    remotePatterns: [
      { protocol: "http", hostname: API_HOST, port: "3001", pathname: "/api/**" },
      { protocol: "http", hostname: "localhost", port: "3001", pathname: "/api/**" },
    ],
  },
};

export default nextConfig;
