import type { NextConfig } from "next";

const shared = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];
// Account and profile pages must never be framed by other sites.
const noFraming = [
  ...shared,
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];

const config: NextConfig = {
  devIndicators: false,
  // Keeps this app's JS/CSS off the main site's paths so joinpatch.org can
  // forward /profile, /nfc, /example, /studio and /profile-assets to this deployment.
  assetPrefix: "/profile-assets",
  // The embedded database is only used for local development and tests.
  serverExternalPackages: ["@electric-sql/pglite"],
  async redirects() {
    return [{ source: "/", destination: "/example", permanent: false }];
  },
  async headers() {
    return [
      { source: "/example", headers: noFraming },
      { source: "/profile/:slug", headers: noFraming },
      { source: "/nfc/:path*", headers: noFraming },
      { source: "/studio/:path*", headers: noFraming },
      { source: "/admin/:path*", headers: noFraming },
      { source: "/profile-assets/:path*", headers: shared },
    ];
  },
};

export default config;
