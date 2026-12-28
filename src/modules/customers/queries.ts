import { sortDirection } from "@/lib/list-sort";
import type { Prisma } from "@/generated/prisma/client";

export function customerFilters(input: { q?: unknown; status?: unknown }) {
  const q = typeof input.q === "string" ? input.q.trim().slice(0, 100).replace(/[\x00]/g, "") : "";
  const status = input.status === "active" || input.status === "inactive" ? input.status : "";
  const where: Prisma.CustomerWhereInput = {};
  if (status) where.active = status === "active";
  if (q) {
    const match = { contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    where.OR = [{ name: match }, { code: match }, { abbreviation: match }, { activity: match }];
  }
  return { q, status, where };
}

export const customerListFields = {
  id: true, name: true, code: true, abbreviation: true, activity: true, website:true, active: true,
  _count: { select: { productionOrders: {where:{deletedAt:null}}, productionUnits: {where:{deletedAt:null}} } },
} satisfies Prisma.CustomerSelect;


export function customerListOrder(sort: unknown): Prisma.CustomerOrderByWithRelationInput[] {
  const orders = sortDirection(sort, "orders");
  const units = sortDirection(sort, "units");
  const code = sortDirection(sort, "customerCode");
  const fallback = [{ name: "asc" }, { id: "asc" }] as const;
  if (orders) return [{ productionOrders: { _count: orders } }, ...fallback];
  if (units) return [{ productionUnits: { _count: units } }, ...fallback];
  if (code) return [{ code: { sort: code, nulls: "last" } }, ...fallback];
  return [...fallback];
}
