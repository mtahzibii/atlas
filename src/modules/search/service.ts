import { configuredProductFilter } from "@/modules/catalog/retirement";
import { applyExcelFont } from "@/lib/report-header";
import { paginationSchema } from "@/lib/pagination";
import ExcelJS from "exceljs";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { normalizeSearch } from "@/modules/documents/policy";
import { jalaliDate } from "@/lib/date";
import { unitStatuses, unitStatusNames } from "@/modules/production/policy";
const query = z.string().trim().min(2).max(100).regex(/^[^\x00]*$/);
export type SearchItem = { kind: string; id: string; title: string; description: string; value: string; href: string };
export async function globalSearch(raw: string) {
  await requireActor(); const q = normalizeSearch(query.parse(raw)), db = getDb(), started = Date.now();
  const rows = await db.$queryRaw<Omit<SearchItem, "href">[]>(Prisma.sql`
    (SELECT 'units'::text kind,u.id,u.identifier title,concat_ws(' · ','شناسه تولید ' || u."identifierSequence",p."partNumber",c.name) description,u.id value FROM "ProductionUnit" u JOIN "ProductModel" p ON p.id=u."productModelId" LEFT JOIN "ProductionOrder" o ON o.id=u."currentOrderId" LEFT JOIN "Customer" c ON c.id=u."customerId" WHERE u."deletedAt" IS NULL AND atlas_search_match(concat_ws(' ',u.identifier,u."identifierSequence",o.number,p."partNumber",c.name),${q}) ORDER BY (atlas_search_text(u.identifier)=${q}) DESC,u.identifier LIMIT 8)
    UNION ALL (SELECT 'orders',o.id,o.number,coalesce(c.name,'بدون مشتری'),o.id FROM "ProductionOrder" o LEFT JOIN "Customer" c ON c.id=o."customerId" WHERE o."deletedAt" IS NULL AND atlas_search_match(concat_ws(' ',o.number,c.name),${q}) ORDER BY (atlas_search_text(o.number)=${q}) DESC,o.number LIMIT 8)
    UNION ALL (SELECT 'customers',id,name,coalesce(code,''),id FROM "Customer" WHERE "deletedAt" IS NULL AND atlas_search_match(concat_ws(' ',name,code),${q}) ORDER BY name LIMIT 8)
    UNION ALL (SELECT 'parts',id,"partNumber",name,id FROM "PartModel" WHERE atlas_search_match(concat_ws(' ',"partNumber",name),${q}) ORDER BY "partNumber" LIMIT 8)
    UNION ALL (SELECT 'products',id,"partNumber",concat_ws(' · ',name,family),id FROM "ProductModel" WHERE atlas_search_match(concat_ws(' ',"partNumber",name,family),${q}) ORDER BY "partNumber" LIMIT 8)
    UNION ALL (SELECT 'serials',i.id,i.serial,concat_ws(' · ',p."partNumber",p.name),i.serial FROM "PartIdentity" i JOIN "PartModel" p ON p.id=i."partModelId" WHERE atlas_search_match(concat_ws(' ',i.serial,p."partNumber"),${q}) ORDER BY (atlas_search_text(i.serial)=${q}) DESC,i.serial LIMIT 8)
    UNION ALL (SELECT 'serials',t.id,t.serial,concat_ws(' · ',p."partNumber",p.name),t.serial FROM "TestedPart" t JOIN "PartModel" p ON p.id=t."partModelId" WHERE NOT EXISTS(SELECT 1 FROM "PartIdentity" i WHERE i.serial=t.serial) AND atlas_search_match(concat_ws(' ',t.serial,p."partNumber"),${q}) ORDER BY (atlas_search_text(t.serial)=${q}) DESC,t.serial LIMIT 8)
    UNION ALL (SELECT 'users',id,"displayName",username,username FROM "User" WHERE atlas_search_match(concat_ws(' ',username,"displayName"),${q}) ORDER BY "displayName" LIMIT 8)
    UNION ALL (SELECT 'documents',d.id,d.title,coalesce((SELECT name FROM "DocumentVersion" v WHERE v."documentId"=d.id ORDER BY version DESC LIMIT 1),''),d.id FROM "Document" d WHERE atlas_search_match(d.title,${q}) OR EXISTS(SELECT 1 FROM "DocumentVersion" v WHERE v."documentId"=d.id AND atlas_search_match(concat_ws(' ',v.title,v.name,v.description),${q})) ORDER BY d.title LIMIT 8)
  `);
  const items = rows.map(r => ({ ...r, href: r.kind === "units" || r.kind === "orders" ? `/${r.kind}/${r.id}` : r.kind === "serials" ? `/serials?serial=${encodeURIComponent(r.value)}` : r.kind === "documents" ? `/documents?document=${r.id}` : r.kind === "customers" ? `/customers/${r.id}` : r.kind === "products" ? `/search?productModelId=${r.id}` : r.kind === "parts" ? `/search?partModelId=${r.id}` : `/search?createdById=${r.id}` }));
  return { items, elapsedMs: Date.now() - started };
}
const uuid = z.string().uuid().optional(), iso = z.string().datetime().optional();
export const unitSearchSchema = z.object({ q: z.string().trim().max(100).regex(/^[^\x00]*$/).default(""), customerId: uuid, productModelId: uuid, partModelId: uuid, purposeId: uuid, createdById: uuid, performedById: uuid, approvedById: uuid, family: z.string().max(40).optional(), stepKey: z.string().regex(/^[A-Z][A-Z0-9_]{1,39}$/).optional(), status: z.enum(unitStatuses).optional(), from: iso, to: iso, hasDocument: z.enum(["yes", "no"]).optional(), sort: z.enum(["identifier", "createdAt", "productionStartedAt", "status"]).default("createdAt"), direction: z.enum(["asc", "desc"]).default("desc"), ...paginationSchema.shape }).refine(f => !f.from || !f.to || f.from <= f.to, "پایان بازه نباید پیش از شروع آن باشد.");
export async function searchOptions() {
  await requireActor(); const db = getDb();
  const [users, products, customers, purposes, parts, templates] = await Promise.all([db.user.findMany({ select: { id: true, displayName: true, username: true }, orderBy: { displayName: "asc" } }), db.productModel.findMany({ where:await configuredProductFilter(db), select: { id: true, partNumber: true, family: true } }), db.customer.findMany({ select: { id: true, name: true } }), db.productionPurpose.findMany({ select: { id: true, name: true } }), db.partModel.findMany({ select: { id: true, partNumber: true, name: true } }), db.workflowTemplate.findMany({ select: { steps: true }, orderBy: { version: "desc" } })]);
  const steps = [...new Map(templates.flatMap(t => (t.steps as unknown as { key: string; title: string }[]).map(s => [s.key, s] as const)).reverse()).values()]; return { users, products, customers, purposes, parts, steps };
}
async function searchWhere(f: z.output<typeof unitSearchSchema>, tx: Prisma.TransactionClient): Promise<Prisma.ProductionUnitWhereInput> {
  const where: Prisma.ProductionUnitWhereInput = { customerId: f.customerId, productModelId: f.productModelId, purposeId: f.purposeId, createdById: f.createdById, status: f.status, ...(f.family ? { productModel: { family: f.family } } : {}), ...(f.partModelId ? { components: { some: { partModelId: f.partModelId, removedAt: null } } } : {}) };
  if (f.q || f.from || f.to) { const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT u.id FROM "ProductionUnit" u LEFT JOIN "ProductionOrder" o ON o.id=u."currentOrderId" LEFT JOIN "Customer" c ON c.id=u."customerId" JOIN "ProductModel" p ON p.id=u."productModelId" WHERE u."deletedAt" IS NULL AND ${f.q ? Prisma.sql`atlas_search_match(concat_ws(' ',u.identifier,u."identifierSequence",o.number,c.name,p."partNumber"),${normalizeSearch(f.q)})` : Prisma.sql`true`} AND ${f.from ? Prisma.sql`(u."productionStartedAt" AT TIME ZONE 'Asia/Tehran')::date >= (${f.from}::timestamptz AT TIME ZONE 'UTC')::date` : Prisma.sql`true`} AND ${f.to ? Prisma.sql`(u."productionStartedAt" AT TIME ZONE 'Asia/Tehran')::date <= (${f.to}::timestamptz AT TIME ZONE 'UTC')::date` : Prisma.sql`true`}`); where.id = { in: rows.map(r => r.id) }; }
  const stage: Prisma.WorkflowStepWhereInput = { key: f.stepKey, performedById: f.performedById, approvedById: f.approvedById };
  const any: Prisma.WorkflowStepWhereInput = { ...stage, OR: [{ documentLinks: { some: { removal: null } } }, { checklistBinding: { instances: { some: { documents: { some: {} } } } } }, { key: "ORDER", run: { unit: { order: { files: { some: {} } } } } }] };
  if (f.stepKey || f.performedById || f.approvedById) where.workflows = { some: { steps: { some: stage } } };
  if (f.hasDocument === "yes") where.workflows = { some: { steps: { some: any } } };
  if (f.hasDocument === "no") where.NOT = { workflows: { some: { steps: { some: any } } } };
  return where;
}
const include = { customer: { select: { name: true } }, productModel: { select: { partNumber: true, family: true } }, order: { select: { id: true, number: true } }, currentOrder: { select: { id: true, number: true } }, purpose: { select: { name: true } }, createdBy: { select: { displayName: true } } };
export async function unitSearch(input: unknown, exporting = false) {
  await requireActor(); const f = unitSearchSchema.parse(input), db = getDb();
  return db.$transaction(async tx => { const where = await searchWhere(f, tx), total = await tx.productionUnit.count({ where }); if (exporting && total > 10000) throw new AppError("برای خروجی، فیلترها را به حداکثر ۱۰۰۰۰ دستگاه محدود کنید.", 413); const items = await tx.productionUnit.findMany({ where, include, orderBy: [f.sort === "productionStartedAt" ? { productionStartedAt: { sort: f.direction, nulls: "last" } } : { [f.sort]: f.direction }, { id: "asc" }], skip: exporting ? 0 : (f.page - 1) * f.pageSize, take: exporting ? 10000 : f.pageSize }); return { items, total, page: f.page }; }, { isolationLevel: "RepeatableRead", timeout: 20000 });
}
export async function exportUnits(input: unknown) {
  const { items } = await unitSearch(input, true), book = new ExcelJS.Workbook(), sheet = book.addWorksheet("دستگاه‌ها", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  sheet.addRow(["شناسه تولید", "شناسه دستگاه", "مدل", "خانواده", "مشتری", "سفارش", "هدف تولید", "وضعیت", "ثبت‌کننده", "شروع تولید"]);
  items.forEach(u => sheet.addRow([u.identifierSequence, u.identifier, u.productModel.partNumber, u.productModel.family, u.customer?.name ?? "بدون مشتری", u.currentOrder?.number ?? "بدون سفارش جاری", u.purpose.name, unitStatusNames[u.status], u.createdBy.displayName, u.productionStartedAt ? jalaliDate(u.productionStartedAt) : ""]));
  sheet.getRow(1).font = { bold: true }; sheet.columns.forEach(c => { c.width = 26; }); sheet.autoFilter = { from: "A1", to: "J1" };
  applyExcelFont(sheet);
  return book.xlsx.writeBuffer();
}
