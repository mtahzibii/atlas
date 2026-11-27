import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
const globalDb = globalThis as unknown as { atlasDb?: PrismaClient };
export function getDb() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL تنظیم نشده است.");
  return globalDb.atlasDb ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL,connectionTimeoutMillis:5000,max:10 }) });
}
