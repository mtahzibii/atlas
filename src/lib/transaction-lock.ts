import type { Prisma } from "@/generated/prisma/client";
// AUTH-05 / ADM-01: PostgreSQL advisory locks return void. executeRaw acquires
// the transaction-scoped lock without asking Prisma to deserialize that column.
export async function transactionLock(tx:Prisma.TransactionClient,key:string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
}
