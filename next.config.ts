import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  output: "standalone",
  outputFileTracingIncludes: { "/api/catalog/[[...path]]": ["./resources/catalog/*.xlsx"] },
  // NFR-13: browser tests must not disturb a developer's running app.
  distDir: process.env.ATLAS_E2E === "1" ? `.next-e2e-${process.env.ATLAS_E2E_PORT??"3100"}` : ".next",
};
export default config;
