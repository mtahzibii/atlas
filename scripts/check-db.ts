import { getDb } from "../src/lib/db";
const db = getDb();
try { await db.$queryRaw`SELECT 1`; console.log("PostgreSQL connection OK"); }
finally { await db.$disconnect(); }
