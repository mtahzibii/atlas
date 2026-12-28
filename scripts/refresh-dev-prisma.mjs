import { existsSync, utimesSync } from "node:fs";

// Next dev watches its configuration for a graceful worker restart. Prisma
// replaces its generated directory, which can leave the old bundle in memory.
if (existsSync(".next/dev/lock")) {
  const now = new Date();
  utimesSync("next.config.ts", now, now);
}
