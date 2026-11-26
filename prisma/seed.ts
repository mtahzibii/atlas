import { getDb } from "../src/lib/db";
// NFR-01/08: only idempotent infrastructure defaults in M0.
const db = getDb();
try {
  await db.systemSetting.upsert({ where: { key: "app" }, update: {}, create: { key: "app", value: { name: "HPDS Atlas", timezone: "Asia/Tehran", milestone: "M0" } } });
  console.log("M0 infrastructure seed completed. No auth users exist until M1.");
} finally { await db.$disconnect(); }
