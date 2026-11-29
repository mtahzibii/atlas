import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  // E2E uses next start against the compiled app. Standalone is a separate
  // deployment package with its own launcher, needed only for release builds.
  output: process.env.ATLAS_E2E === "1" ? undefined : "standalone",
  // ExcelJS uses Node filesystem/ZIP helpers. Native module caching also prevents
  // its tmp dependency from registering another process exit hook on HMR reloads.
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: { "/api/workflow/[[...path]]": ["./node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2"], "/api/catalog/[[...path]]": ["./resources/catalog/*.xlsx"], "/api/checklists/[[...path]]": ["./public/brand/hpds-logo.jpg", "./node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2"] },
  // NFR-13: browser tests must not disturb a developer's running app.
  distDir: process.env.ATLAS_E2E === "1" ? `.next-e2e-${process.env.ATLAS_E2E_PORT??"3100"}` : ".next",
};
export default config;
