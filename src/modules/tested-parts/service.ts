import { accountAccess } from "@/modules/auth/access";
import { sortDirection } from "@/lib/list-sort";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { transactionLock } from "@/lib/transaction-lock";
import { audit, setAuditActor } from "@/modules/audit/service";
import { requireActor } from "@/modules/auth/service";
import type { Permission } from "@/modules/auth/policy";
import { batchSchema, currentJalaliDate, listSchema, normalizeSerial, partChangeSchema, validateChange } from "./policy";
import { jalaliInput } from "@/lib/date";

export async function testedMutation<T>(permission: Permission, work: (tx: Prisma.TransactionClient, actorId: string) => Promise<T>) {
  const actor = await requireActor(permission);
  return getDb().$transaction(async tx => {
    await transactionLock(tx, "atlas:admin-write");
    const user = await tx.user.findUnique({ where: { id: actor.id }, include: { roles: { include: { role: true } } } });
    if (!user?.active || !accountAccess(user).permissions.includes(permission)) throw new AppError("دسترسی شما تغییر کرده است؛ اطلاعات را تازه کنید.", 403);
    await setAuditActor(tx, actor.id);
    return work(tx, actor.id);
  }, { timeout: 60000 });
}
export async function testedOptions() {
  const actor = await requireActor(); const db = getDb();
  const [categories, models, users] = await Promise.all([
    db.partCategory.findMany({ select:{id:true,name:true,active:true,serialPolicy:true}, orderBy: { name: "asc" } }),
    db.partModel.findMany({ select:{id:true,name:true,categoryId:true,partNumber:true,active:true}, orderBy: { partNumber: "asc" } }),
    db.user.findMany({ select: { id: true, displayName: true }, orderBy: { displayName: "asc" } }),
  ]);
  return { categories, models, users, canManage: actor.permissions.includes("tested-parts.manage"), canStatus: actor.permissions.includes("tested-parts.status") };
}
export async function checkSerials(input: unknown) {
  await requireActor();
  const { serials } = z.object({ serials: z.array(z.string().max(256)).max(500) }).parse(input);
  const normalized = serials.map(normalizeSerial);
  const existing = await getDb().testedPart.findMany({ where: { serial: { in: normalized.filter(Boolean) } }, select: { id: true, serial: true, status: true, installedUnitId: true, installedUnitLabel: true, batch: { select: { code: true } } } });
  return { matches: normalized.map((serial, index) => ({ index, serial, repeatedInBatch: !!serial && normalized.indexOf(serial) !== index, existing: existing.find(p => p.serial === serial) ?? null })) };
}
export async function createBatch(input: unknown) {
  const data = batchSchema.parse(input);
  if (data.testedAt > jalaliInput.parse(currentJalaliDate())) throw new AppError("تاریخ تست نمی‌تواند در آینده باشد.");
  return testedMutation("tested-parts.manage", async (tx, actorId) => {
    const model = await tx.partModel.findUnique({ where: { id: data.partModelId }, include: { category: true } });
    if (!model?.active || !model.category.active) throw new AppError("مدل قطعه و دسته فعال را انتخاب کنید.");
    if (model.category.serialPolicy === "NONE") throw new AppError("این دسته فاقد سریال است؛ ثبت گروهی قطعات سریال‌دار را برای دسته دیگری انجام دهید.");
    const duplicates = await tx.testedPart.findMany({ where: { serial: { in: data.parts.map(p => p.serial) } }, select: { serial: true, batch: { select: { code: true } }, installedUnitLabel: true } });
    if (duplicates.length) throw new AppError(`سریال تکراری است: ${duplicates.map(p => `${p.serial} (${p.installedUnitLabel || p.batch.code})`).join("، ")}`, 409);
    const identities = await tx.partIdentity.findMany({ where: { serial: { in: data.parts.map(p => p.serial) } }, include: { installations: { include: { unit: { select: { id: true, identifier: true } } } } } });
    for (const identity of identities) {
      const input = data.parts.find(p => p.serial === identity.serial)!;
      if (identity.partModelId !== model.id) throw new AppError("این سریال قبلاً با مدل قطعه دیگری نصب شده است.", 409);
      if (identity.installations.some(i => !i.removedAt) && input.result === "FAIL") throw new AppError("برای ثبت نتیجه رد، ابتدا قطعه را از دستگاه خارج کنید.");
    }
    const id = randomUUID();
    const batch = await tx.testBatch.create({ data: { id, code: `TST-${id.replaceAll("-", "").slice(0, 16).toUpperCase()}`, partModelId: model.id, testedAt: data.testedAt, notes: data.notes, createdById: actorId,
      parts: { create: data.parts.map(p => ({ ...p, partModelId: model.id, testedAt: data.testedAt, status: p.result === "PASS" ? "FREE" : "DEFECTIVE", createdById: actorId })) } }, include: { parts: { orderBy: { serial: "asc" } } } });
    for (const part of batch.parts) {
      const identity = identities.find(p => p.serial === part.serial), installed = identity?.installations.find(i => !i.removedAt);
      if (identity) {
        const status = part.result === "FAIL" ? "DEFECTIVE" : identity.status;
        await tx.partIdentity.update({ where: { id: identity.id }, data: { testedPartId: part.id, status } });
        const linked = await tx.testedPart.update({ where: { id: part.id }, data: { status, everInstalled: identity.installations.length > 0, installedUnitId: installed?.unitId ?? null, installedUnitLabel: installed?.unit.identifier ?? null } });
        await tx.partIdentityEvent.create({ data: { identityId: identity.id, action: "TEST_REGISTERED", reason: "ثبت سابقه تست قطعه دارای تاریخچه نصب", after: { testedPartId: part.id, result: part.result, status }, createdById: actorId } });
        Object.assign(part, linked);
      }
      await tx.testedPartEvent.create({ data: { partId: part.id, action: "REGISTERED", after: { serial: part.serial, result: part.result, status: part.status }, reason: "ثبت اولیه نتیجه تست", createdById: actorId } });
    }
    await audit(tx, actorId, "TEST_BATCH_CREATED", "TestBatch", batch.id, undefined, { code: batch.code, count: batch.parts.length });
    return batch;
  });
}
export async function changePart(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = partChangeSchema.parse(input);
  const actor = await requireActor();
  if (data.serial !== undefined && !actor.permissions.includes("tested-parts.manage") || data.status !== undefined && !actor.permissions.includes("tested-parts.status")) throw new AppError("دسترسی تغییر سریال یا وضعیت ندارید.", 403);
  return testedMutation(data.serial !== undefined ? "tested-parts.manage" : "tested-parts.status", async (tx, actorId) => {
    // Revalidate both grants for requests that combine serial and status changes.
    if (data.serial !== undefined && data.status !== undefined) {
      const user = await tx.user.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
      if (!user?.active || !accountAccess(user).permissions.includes("tested-parts.status")) throw new AppError("دسترسی تغییر وضعیت ندارید.", 403);
    }
    const part = await tx.testedPart.findUnique({ where: { id } });
    if (!part) throw new AppError("قطعه پیدا نشد.", 404);
    if (part.revision !== data.expectedRevision) throw new AppError("این رکورد تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    try { validateChange(part, data); } catch (e) { throw new AppError((e as Error).message); }
    if (data.serial && data.serial !== part.serial) {
      const duplicate = await tx.testedPart.findUnique({ where: { serial: data.serial }, include: { batch: { select: { code: true } } } });
      if (duplicate) throw new AppError(`سریال قبلاً در ${duplicate.installedUnitLabel || duplicate.batch.code} ثبت شده است.`, 409);
    }
    const after = await tx.testedPart.update({ where: { id }, data: { ...(data.serial !== undefined ? { serial: data.serial } : {}), ...(data.status !== undefined ? { status: data.status } : {}), revision: { increment: 1 } } });
    const identity = await tx.partIdentity.findUnique({ where: { testedPartId: id } });
    if (identity && data.status !== undefined) {
      await tx.partIdentity.update({ where: { id: identity.id }, data: { status: data.status } });
      await tx.partIdentityEvent.create({ data: { identityId: identity.id, action: "DISPOSITION", before: { status: part.status }, after: { status: data.status }, reason: data.reason, createdById: actorId } });
    }
    await tx.testedPartEvent.create({ data: { partId: id, action: "UPDATED", before: { serial: part.serial, status: part.status }, after: { serial: after.serial, status: after.status }, reason: data.reason, createdById: actorId } });
    await audit(tx, actorId, "TESTED_PART_CHANGED", "TestedPart", id, { serial: part.serial, status: part.status }, { serial: after.serial, status: after.status, reason: data.reason });
    return after;
  });
}
const includePart = { installedUnit: { select: { identifierSequence:true, orderId: true, customer: { select: { name: true } } } }, partModel: { include: { category: true } }, batch: { select: { id: true, code: true } }, createdBy: { select: { id: true, displayName: true } } } satisfies Prisma.TestedPartInclude;
export function testedWhere(input: unknown) {
  const filters = listSchema.parse(input);
  const where: Prisma.TestedPartWhereInput = {
    ...(filters.categoryId ? { partModel: { categoryId: filters.categoryId } } : {}), ...(filters.partModelId ? { partModelId: filters.partModelId } : {}), ...(filters.createdById ? { createdById: filters.createdById } : {}), ...(filters.status ? { status: filters.status } : {}), ...(filters.result ? { result: filters.result } : {}),
    ...(filters.from || filters.to ? { testedAt: { ...(filters.from ? { gte: filters.from } : {}), ...(filters.to ? { lt: new Date(filters.to.getTime() + 86400000) } : {}) } } : {}),
    ...(filters.q ? { OR: [{ serial: { contains: normalizeSerial(filters.q), mode: "insensitive" } }, { partModel: { name: { contains: filters.q, mode: "insensitive" } } }, { partModel: { partNumber: { contains: filters.q, mode: "insensitive" } } }, { batch: { code: { contains: filters.q, mode: "insensitive" } } }] } : {}),
  };
  return { filters, where };
}
export async function listTestedParts(input: unknown, exportAll = false) {
  await requireActor(); const { filters, where } = testedWhere(input); const db = getDb();
  return db.$transaction(async tx => {
    const counts = await tx.testedPart.count({ where, select: { _all: true, installedUnitId: true } });
    const total = counts._all;
    if (exportAll && total > 20000) throw new AppError("برای خروجی بیش از ۲۰۰۰۰ قطعه، فیلتر دقیق‌تری انتخاب کنید.");
    const productionId = sortDirection(filters.sort, "productionId");
    const testedAt = sortDirection(filters.sort, "testedAt");
    const skip = exportAll ? 0 : (filters.page - 1) * filters.pageSize;
    const take = exportAll ? 20000 : filters.pageSize;
    // Keep uninstalled parts last even on descending PostgreSQL sorts.
    const assigned = counts.installedUnitId;
    const items = await tx.testedPart.findMany({
      where: productionId ? { AND: [where, { installedUnitId: { not: null } }] } : where,
      include: includePart, skip, take,
      orderBy: productionId ? [{ installedUnit: { identifierSequence: productionId } }, { id: "asc" }]
        : testedAt ? [{ testedAt }, { id: "asc" }] : [{ createdAt: "desc" }, { id: "asc" }],
    });
    if (productionId && assigned < total && skip + take > assigned) {
      items.push(...await tx.testedPart.findMany({
        where: { AND: [where, { installedUnitId: null }] }, include: includePart,
        orderBy: { id: "asc" }, skip: Math.max(0, skip - assigned), take: take - items.length,
      }));
    }
    return { total, page: filters.page, pageSize: filters.pageSize, items };
  }, { isolationLevel: "RepeatableRead" });
}
export async function testedDetail(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const part = await getDb().testedPart.findUnique({ where: { id }, include: { ...includePart, identity: { include: { installations: { include: { unit: { select: { id: true, identifier: true } } }, orderBy: { installedAt: "asc" } } } }, batch: { include: { files: true } }, files: true, events: { include: { createdBy: { select: { displayName: true } } }, orderBy: { createdAt: "asc" } } } });
  if (!part) throw new AppError("قطعه پیدا نشد.", 404);
  return part;
}
