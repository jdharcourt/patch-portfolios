import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Keeps this app's JS/CSS off the main site's paths so joinpatch.org can
  // rewrite /profile, /nfc, /example, /studio and /profile-assets to this deployment.
  assetPrefix: "/profile-assets",
  async redirects() {
    return [{ source: "/", destination: "/example", permanent: false }];
  },
};

export default config;
