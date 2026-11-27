import type { Prisma } from "@/generated/prisma/client";
// AUD-01: never log credentials, hashes or bearer tokens.
const forbidden = new Set(["password", "passwordHash", "token", "tokenHash", "currentPassword", "newPassword"]);
export function redactAudit(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(redactAudit);
  if (typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !forbidden.has(key)).map(([k,v]) => [k,redactAudit(v)]));
  return value;
}
// AUD-01: actor attribution for PostgreSQL row-level audit triggers.
export async function setAuditActor(tx:Prisma.TransactionClient,actorId:string|null) {
  await tx.$queryRaw`SELECT set_config('atlas.actor_id', ${actorId??""}, true)`;
}
export async function audit(tx: Prisma.TransactionClient, actorId: string | null, action: string, entity: string, entityId: string, before?: unknown, after?: unknown) {
  return tx.auditEvent.create({ data: { actorId, action, entity, entityId,
    ...(before === undefined ? {} : { before: redactAudit(before) as Prisma.InputJsonValue }),
    ...(after === undefined ? {} : { after: redactAudit(after) as Prisma.InputJsonValue }),
  } });
}
