import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { NextConfig } from "next";
const config: NextConfig = {
  webpack(config, { dev, isServer }) {
    // The schema can be edited before prisma generate replaces the runtime.
    // Both changes must invalidate the cached server modules independently.
    if (dev && isServer && config.cache?.type === "filesystem") {
      const inputs = [
        "prisma/schema.prisma",
        "src/generated/prisma/internal/class.ts",
        "src/generated/prisma/internal/prismaNamespace.ts",
      ].map(file => resolve(file)).filter(file => existsSync(file));
      const hash = createHash("sha256");
      for (const file of inputs) hash.update(readFileSync(file));
      config.cache.version = [config.cache.version, hash.digest("hex")].join("-");
      config.cache.buildDependencies = { ...config.cache.buildDependencies, atlasPrisma: inputs };
    }
    return config;
  },
  poweredByHeader: false,
  // E2E uses next start against the compiled app. Standalone is a separate
  // deployment package with its own launcher, needed only for release builds.
  // output: process.env.ATLAS_E2E === "1" ? undefined : "standalone",
  // ExcelJS uses Node filesystem/ZIP helpers. Native module caching also prevents
  // its tmp dependency from registering another process exit hook on HMR reloads.
  serverExternalPackages: ["exceljs"],
  outputFileTracingIncludes: { "/documents": ["./resources/manuals/*/guide.md"], "/api/documents/manual-assets/*/*": ["./resources/manuals/*/*.png"], "/api/workflow/[[...path]]": ["./node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2"], "/api/catalog/[[...path]]": ["./resources/catalog/*.xlsx"], "/api/checklists/[[...path]]": ["./public/brand/hpds-logo.jpg", "./node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2"] },
  // NFR-13: browser tests must not disturb a developer's running app.
  distDir: process.env.ATLAS_E2E === "1" ? `.next-e2e-${process.env.ATLAS_E2E_PORT??"3100"}` : ".next",
};
export default config;
