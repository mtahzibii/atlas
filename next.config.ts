import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  // NFR-13: browser tests must not disturb a developer's running app.
  distDir: process.env.ATLAS_E2E === "1" ? ".next-e2e" : ".next",
};
export default config;
