import { publishBom, resolveBomRows } from "@/modules/catalog/service";
import { createWorkflow } from "@/modules/workflow/provision";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma, ProductionUnit } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { transactionLock } from "@/lib/transaction-lock";
import { setAuditActor } from "@/modules/audit/service";
import { requireActor } from "@/modules/auth/service";
import type { Permission } from "@/modules/auth/policy";
import type { OrderPreview } from "./types";
import { bomRowSchema, type BomSnapshotRow } from "@/modules/catalog/schemas";
import { actionSchema, createOrderSchema, identifierConfigSchema, identifierDefaults, jalaliYear, orderEditSchema, orderSchema, orderStatus, purposeSchema, purposeNeedsCustomer, transition, unitEditSchema, unitIdentifier, unitStatuses } from "./policy";
type Tx = Prisma.TransactionClient;
const actorSelect = { id: true, displayName: true };
export async function productionMutation<T>(permission: Permission, work: (tx: Tx, actorId: string) => Promise<T>) {
  const actor = await requireActor(permission);
  return getDb().$transaction(async tx => {
    await transactionLock(tx, "atlas:admin-write");
    const user = await tx.user.findUnique({ where: { id: actor.id }, include: { roles: { include: { role: true } } } });
    if (!user?.active || !user.roles.some(r => r.role.permissions.includes(permission))) throw new AppError("دسترسی این عملیات را ندارید.", 403);
    await setAuditActor(tx, actor.id); return work(tx, actor.id);
  }, { timeout: 60000 });
}
export async function identifierConfig(tx: Tx = getDb()) {
  const setting = await tx.systemSetting.findUnique({ where: { key: "unitIdentifiers" } });
  return setting ? identifierConfigSchema.parse(setting.value) : identifierDefaults;
}
async function numbering(tx: Tx) {
  const year = jalaliYear();
  const counter = await tx.unitIdentifierCounter.findFirst({ orderBy: { lastValue: "desc" } });
  const issued = (await tx.productionUnit.aggregate({ _max: { identifierSequence: true } }))._max.identifierSequence ?? 0;
  const last = Math.max(counter?.lastValue ?? 0, issued);
  return { year, last, issued, hasGap: last > issued, config: await identifierConfig(tx) };
}
export async function productionOptions() {
  const actor = await requireActor(); const db = getDb();
  const [purposes, customers, products, boms, parents, orders] = await Promise.all([
    db.productionPurpose.findMany({ orderBy: { name: "asc" } }), db.customer.findMany({ orderBy: { name: "asc" },select:{id:true,name:true,code:true,abbreviation:true,address:true,activity:true,website:true,description:true,active:true} }),
    db.productModel.findMany({ orderBy: { partNumber: "asc" } }), db.bomVersion.findMany({ select: { id: true, productModelId: true, version: true, customerId: true, orderReference: true }, orderBy: { version: "desc" } }),
    db.productionUnit.findMany({ where: { unitType: "DPE", status: { not: "CANCELLED" } }, select: { id: true, identifier: true, customerId: true, status: true }, orderBy: { createdAt: "desc" } }),
    db.productionOrder.findMany({ select:{id:true,number:true,customerId:true}, orderBy:{createdAt:"desc"} }),
  ]);
  return { orders, purposes: purposes.map(p => ({ ...p, requiresCustomer: purposeNeedsCustomer(p) })), customers, products, boms, parents, canManage: actor.permissions.includes("production.manage"), canControl: actor.permissions.includes("production.control"), canConfigure: actor.permissions.includes("settings.manage"), canCatalog: actor.permissions.includes("catalog.manage") };
}
export async function productionBom(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const bom = await getDb().bomVersion.findUnique({ where: { id }, select: { id: true, productModelId: true, version: true, rows: true,customerId:true,orderReference:true } });
  if (!bom) throw new AppError("لیست قطعات پیدا نشد.", 404);
  return {...bom,customized:!!(bom.customerId || bom.orderReference)};
}
async function planOrder(tx: Tx, data: z.output<typeof orderSchema>) {
  const purpose = await tx.productionPurpose.findUnique({ where: { id: data.purposeId } });
  if (!purpose?.active) throw new AppError("هدف تولید فعال را انتخاب کنید.");
  const needsCustomer = purposeNeedsCustomer(purpose);
  if (!needsCustomer && (data.customerId || data.customerName)) throw new AppError("برای این هدف تولید، مشتری در زمان ایجاد سفارش ثبت نمی‌شود؛ تخصیص بعدی از شناسنامه دستگاه انجام می‌شود.");
  let customer = data.customerId ? await tx.customer.findUnique({ where: { id: data.customerId } }) : null;
  if (data.customerId && (!customer?.active || data.customerName && customer.name !== data.customerName)) throw new AppError("نام مشتری انتخاب‌شده معتبر نیست؛ نام را دوباره بررسی کنید.");

  if (customer && !customer.active) throw new AppError("این مشتری غیرفعال است؛ از پنل مدیریت آن را بررسی کنید.");
  data.customerId = customer?.id ?? null;

  if (needsCustomer && !customer) throw new AppError("ابتدا مشتری را در کاتالوگ ثبت کنید و سپس از فهرست انتخاب کنید.");
  if (data.customerId && !await tx.customer.count({ where: { id: data.customerId, active: true } })) throw new AppError("مشتری فعال را انتخاب کنید.");
  const numbers = await numbering(tx); let sequence = numbers.last;
  const existing = data.existingOrderId ? await tx.productionOrder.findUnique({ where: { id: data.existingOrderId } }) : null;
  if (data.existingOrderId && (!existing || existing.revision !== data.expectedOrderRevision)) throw new AppError("سفارش تغییر کرده است؛ دوباره دریافت کنید.", 409);
  if (existing) { if (existing.customerId !== data.customerId || existing.purposeId !== data.purposeId || await tx.productionUnit.count({ where: { orderId: existing.id, status: { not: "CANCELLED" } } }) === 0) throw new AppError("افزودن دستگاه به این سفارش مجاز نیست."); data.number = existing.number; data.priority = existing.priority as typeof data.priority; data.notes=existing.notes;data.dueAt=existing.dueAt ?? ""; }
  data.number ||= "ORD-"+numbers.year+"-"+String(numbers.last+1).padStart(6,"0");
  const duplicate = await tx.productionOrder.findUnique({ where: { number: data.number } });
  if (duplicate && duplicate.id !== existing?.id) throw new AppError("شماره سفارش قبلاً ثبت شده است.",409);
  const plans: { id: string; identifier: string; sequence: number; line: number; ordinal: number; productModelId: string; bomVersionId: string; unitType: string; snapshot: Prisma.InputJsonObject; parentId: string | null }[] = [];
  const lineSnapshots: OrderPreview["lines"] = [];
  for (const [index, line] of data.lines.entries()) {
    const product = await tx.productModel.findUnique({ where: { id: line.productModelId } });
    const bom = await tx.bomVersion.findUnique({ where: { id: line.bomVersionId } });
    if (!product?.active || !bom || bom.productModelId !== product.id) throw new AppError(`مدل و نسخه LOM ردیف ${index + 1} معتبر نیست.`);
    if (bom.customerId && bom.customerId !== data.customerId || bom.orderReference && bom.orderReference.trim().toUpperCase() !== data.number) throw new AppError("LOM سفارشی متعلق به مشتری یا سفارش دیگری است.");
    if(line.customRows) {
      await resolveBomRows(tx,line.customRows);
    }
    if (product.unitType === "DPE" && (line.parentUnitId || line.parentLineIndex !== null)) throw new AppError("شاسی DPE نمی‌تواند والد داشته باشد.");
    lineSnapshots.push({ position: index, quantity: line.quantity, product: { id: product.id, name: product.name, partNumber: product.partNumber, family: product.family, unitType: product.unitType, chassisBrand: product.chassisBrand, controllerModel: product.controllerModel, description: product.description }, bom: { id: bom.id, version: bom.version, customized: !!line.customRows || !!bom.customerId || !!bom.orderReference, rows: line.customRows ? await resolveBomRows(tx, line.customRows) : bom.rows as unknown as BomSnapshotRow[] } });
    for (let ordinal = 0; ordinal < line.quantity; ordinal++) {
      let identifier: string; try { identifier = unitIdentifier(product, numbers.year, ++sequence, numbers.config); } catch (e) { throw new AppError((e as Error).message); }
      plans.push({ id: randomUUID(), identifier, sequence, line: index, ordinal, productModelId: product.id, bomVersionId: bom.id, unitType: product.unitType, parentId: line.parentUnitId, snapshot: { name: product.name, partNumber: product.partNumber, family: product.family, unitType: product.unitType, chassisBrand: product.chassisBrand, controllerModel: product.controllerModel } });
    }
  }
  for (const p of plans.filter(p => p.unitType === "DAE")) {
    const line = data.lines[p.line];
    if (line.parentLineIndex !== null) {
      const parent = plans.find(other => other.line === line.parentLineIndex && other.ordinal === line.parentUnitIndex);
      if (!parent || parent.unitType !== "DPE") throw new AppError("والد همان سفارش باید یک دستگاه DPE معتبر باشد.");
      p.parentId = parent.id;
    } else if (p.parentId) {
      const parent = await tx.productionUnit.findUnique({ where: { id: p.parentId } });
      if (!parent || parent.unitType !== "DPE" || parent.status === "CANCELLED" || parent.customerId !== data.customerId || !!data.customerName && !customer) throw new AppError("والد باید DPE معتبر با همان مشتری باشد.");
    }
    if (!p.parentId && (purpose.code !== "PREPRODUCTION" || data.customerId || data.customerName)) throw new AppError("DAE بدون والد فقط برای پیش‌تولید بدون مشتری مجاز است.");
  }
  if (new Set(plans.map(p => p.identifier)).size !== plans.length || await tx.productionUnit.count({ where: { identifier: { in: plans.map(p => p.identifier) } } })) throw new AppError("شناسه پیشنهادی تکراری است؛ تنظیم الگو را بررسی کنید.", 409);
  return { plans, numbers, lineSnapshots, customer, purpose, existing };
}
export async function previewOrder(input: unknown) {
  const data = orderSchema.parse(input);
  return productionMutation("production.manage", async tx => {
    const plan = await planOrder(tx, data);
    const parents = await tx.productionUnit.findMany({ where: { id: { in: [...new Set(plan.plans.flatMap(p => p.parentId ? [p.parentId] : []))] } }, select: { id: true, identifier: true } });
    return {
      generatedAt: new Date().toISOString(),
      order: { number: data.number, priority: data.priority, dueAt: data.dueAt ? data.dueAt.toISOString() : null, notes: data.notes, purpose: { code: plan.purpose.code, name: plan.purpose.name }, customer: plan.customer ? { id: plan.customer.id, name: plan.customer.name, code: plan.customer.code, description: plan.customer.description, abbreviation:plan.customer.abbreviation,address:plan.customer.address,activity:plan.customer.activity,website:plan.customer.website,logoData:plan.customer.logoData,isNew: false } : null },
      lines: plan.lineSnapshots, year: plan.numbers.year, hasGap: plan.numbers.hasGap,
      warnings: plan.numbers.hasGap ? [`شماره بعدی ${plan.numbers.last + 1} است؛ آخرین شماره صادرشده ${plan.numbers.issued} بوده است.`] : [],
      units: plan.plans.map(p => ({ identifier: p.identifier, sequence: p.sequence, line: p.line, ordinal: p.ordinal, unitType: p.unitType, product: String(p.snapshot.partNumber), parentId: p.parentId, parentIdentifier: plan.plans.find(other => other.id === p.parentId)?.identifier ?? parents.find(other => other.id === p.parentId)?.identifier ?? null })),
    } satisfies OrderPreview;
  });
}
export async function recordEvent(tx: Tx, actorId: string, unit: { id: string; orderId: string } | null, orderId: string, action: string, reason: string, before: unknown, after: unknown) {
  return tx.productionEvent.create({ data: { orderId, unitId: unit?.id ?? null, action, reason, createdById: actorId, ...(before === undefined ? {} : { before: JSON.parse(JSON.stringify(before)) as Prisma.InputJsonValue }), after: JSON.parse(JSON.stringify(after)) as Prisma.InputJsonValue } });
}
async function bumpOrders(tx: Tx, ids: (string | null)[]) { await tx.productionOrder.updateMany({ where: { id: { in: [...new Set(ids.filter((id): id is string => !!id))] } }, data: { revision: { increment: 1 } } }); }
async function nextExpansion(tx: Tx, parentId: string, actorId: string, child: { id: string; identifier: string; orderId: string }, reason: string) {
  const parent = await tx.productionUnit.update({ where: { id: parentId }, data: { expansionCounter: { increment: 1 }, revision: { increment: 1 } } });
  await recordEvent(tx, actorId, parent, parent.orderId, "EXPANSION_LINKED", reason, undefined, { childId: child.id, identifier: child.identifier, expansionNumber: parent.expansionCounter });
  await bumpOrders(tx, [parent.orderId]); return parent.expansionCounter;
}
export async function createOrder(input: unknown) {
  const data = createOrderSchema.parse(input);
  return productionMutation("production.manage", async (tx, actorId) => {
    const { plans, numbers, existing } = await planOrder(tx, data.order);
    if (JSON.stringify(plans.map(p => p.identifier)) !== JSON.stringify(data.expectedIdentifiers)) throw new AppError("شناسه‌های پیشنهادی تغییر کرده‌اند؛ پیش‌نمایش تازه را بررسی و تأیید کنید.", 409);
    if (numbers.hasGap && !data.acknowledgeGaps) throw new AppError("هشدار فاصله شمارنده را تأیید کنید.");
    const order = existing ?? await tx.productionOrder.create({ data: { number: data.order.number, customerId: data.order.customerId, purposeId: data.order.purposeId, priority: data.order.priority, dueAt: data.order.dueAt || null, notes: data.order.notes, createdById: actorId } });
    const lines = [];
    const offset = existing ? (await tx.productionOrderLine.aggregate({where:{orderId:order.id},_max:{position:true}}))._max.position! + 1 : 0;
    for (const [index, line] of data.order.lines.entries()) {
      if (line.customRows) {
        const latest = await tx.bomVersion.findFirst({where:{productModelId:line.productModelId},orderBy:{version:"desc"}});
        const custom = await publishBom(tx,actorId,{productModelId:line.productModelId,expectedLatestVersion:latest?.version ?? 0,derivedFromId:line.bomVersionId,customerId:data.order.customerId,orderReference:order.number,reason:"شخصی‌سازی برای دستگاه "+plans.find(p=>p.line===index)!.identifier,rows:line.customRows});
        line.bomVersionId=custom.id; plans.filter(p=>p.line===index).forEach(p=>p.bomVersionId=custom.id);
      }
      lines.push(await tx.productionOrderLine.create({data:{orderId:order.id,position:index+offset,productModelId:line.productModelId,bomVersionId:line.bomVersionId,quantity:line.quantity}}));
    }
    for (const p of [...plans.filter(p => p.unitType === "DPE"), ...plans.filter(p => p.unitType === "DAE")]) {
      const expansionNumber = p.parentId ? await nextExpansion(tx, p.parentId, actorId, { id: p.id, identifier: p.identifier, orderId: order.id }, "افزودن DAE از سفارش تولید") : null;
      const unit = await tx.productionUnit.create({ data: { id: p.id, identifier: p.identifier, identifierYear: numbers.year, identifierSequence: p.sequence, orderId: order.id, currentOrderId: order.id, orderLineId: lines[p.line].id, ordinal: p.ordinal, productModelId: p.productModelId, bomVersionId: p.bomVersionId, productSnapshot: p.snapshot, unitType: p.unitType, purposeId: data.order.purposeId, customerId: data.order.customerId, customerAssignedAt: data.order.customerId ? new Date() : null, parentId: p.parentId, expansionNumber, createdById: actorId } });
      await createWorkflow(tx, unit, actorId);
      await recordEvent(tx, actorId, unit, order.id, "CREATED", "ایجاد از سفارش تولید", undefined, { identifier: unit.identifier, customerId: unit.customerId, bomVersionId: unit.bomVersionId, parentId: unit.parentId });
    }
    await tx.unitIdentifierCounter.upsert({ where: { year: numbers.year }, create: { year: numbers.year, lastValue: plans.at(-1)!.sequence }, update: { lastValue: plans.at(-1)!.sequence } });
    if(existing) await bumpOrders(tx,[existing.id]);
    await recordEvent(tx, actorId, null, order.id, existing ? "DEVICES_ADDED" : "ORDER_CREATED", "ثبت سفارش و تأیید شناسه‌ها", undefined, { number: order.number, identifiers: plans.map(p => p.identifier) });
    return { id: order.id, number: order.number, units: plans.map(p => ({ id: p.id, identifier: p.identifier })) };
  });
}
const relationUnit = { customer: true, purpose: true, currentOrder: { select: { id:true, number:true, files:{select:{id:true,name:true},orderBy:{version:"desc"},take:1} } }, order: { select: { id: true, number: true, files: { select: { id: true, name: true }, orderBy: { version: "desc" }, take: 1 } } }, parent: { select: { id: true, identifier: true, status: true } } } satisfies Prisma.ProductionUnitInclude;
export async function unitDetail(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const unit = await getDb().productionUnit.findUnique({ where: { id }, include: { ...relationUnit, bomVersion: true, expansions: { select: { id: true, identifier: true, status: true, expansionNumber: true }, orderBy: { expansionNumber: "asc" } }, events: { include: { createdBy: { select: actorSelect } }, orderBy: { createdAt: "asc" } } } });
  if (!unit) throw new AppError("دستگاه پیدا نشد.", 404); return unit;
}
export async function orderDetail(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const order = await getDb().productionOrder.findUnique({ where: { id }, include: { customer: true, purpose: true, createdBy: { select: actorSelect }, lines: { include: { productModel: true, bomVersion: true }, orderBy: { position: "asc" } }, allocatedUnits: { include: relationUnit, orderBy: [{ identifierSequence: "asc" }] }, files: { orderBy: { version: "desc" } }, events: { include: { createdBy: { select: actorSelect }, unit: { select: { identifier: true } } }, orderBy: { createdAt: "asc" } } } });
  if (!order) throw new AppError("سفارش پیدا نشد.", 404); return { ...order, units: order.allocatedUnits, status: orderStatus(order.allocatedUnits.map(u => u.status)) };
}
const filterSchema = z.object({ q: z.string().trim().max(100).default(""), page: z.coerce.number().int().min(1).max(100000).default(1), customerId: z.string().uuid().optional(), productModelId: z.string().uuid().optional(), purposeId: z.string().uuid().optional(), status: z.string().max(30).optional() });
export async function listProduction(kind: "orders" | "units", input: unknown, exporting = false) {
  await requireActor(); const f = filterSchema.parse(input); const db = getDb();
  if (kind === "units") {
    if (f.status && !unitStatuses.includes(f.status as typeof unitStatuses[number])) throw new AppError("وضعیت دستگاه معتبر نیست.");
    const where: Prisma.ProductionUnitWhereInput = { ...(f.q ? { OR: [{ identifier: { contains: f.q, mode: "insensitive" } }, { currentOrder: { number: { contains: f.q, mode: "insensitive" } } }] } : {}), ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.productModelId ? { productModelId: f.productModelId } : {}), ...(f.purposeId ? { purposeId: f.purposeId } : {}), ...(f.status ? { status: f.status } : {}) };
    const [total, items] = await db.$transaction([db.productionUnit.count({ where }), db.productionUnit.findMany({ where, include: relationUnit, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: exporting ? 0 : (f.page - 1) * 50, take: exporting ? 10000 : 50 })]); return { items, total, page: f.page };
  }
  const stateFilters: Record<string, Prisma.ProductionOrderWhereInput> = { CANCELLED: { allocatedUnits: { every: { status: "CANCELLED" }, some: {} } }, COMPLETED: { allocatedUnits: { every: { status: { in: ["CANCELLED", "WAREHOUSE", "DELIVERED"] } }, some: { status: { not: "CANCELLED" } } } }, IN_PRODUCTION: { allocatedUnits: { some: { status: { in: ["IN_PRODUCTION", "RETURNED"] } } } }, PAUSED: { allocatedUnits: { some: { status: "PAUSED" }, none: { status: { in: ["IN_PRODUCTION", "RETURNED"] } } } }, WAITING: { OR: [{ allocatedUnits: { none: {} } }, { allocatedUnits: { some: { status: "WAITING" }, none: { status: { in: ["IN_PRODUCTION", "RETURNED", "PAUSED"] } } } }] } };
  if (f.status && !stateFilters[f.status]) throw new AppError("وضعیت سفارش معتبر نیست.");
  const where: Prisma.ProductionOrderWhereInput = { ...(f.q ? { OR: [{ number: { contains: f.q, mode: "insensitive" } }, { allocatedUnits: { some: { identifier: { contains: f.q, mode: "insensitive" } } } }] } : {}), ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.purposeId ? { purposeId: f.purposeId } : {}), ...(f.productModelId ? { allocatedUnits: { some: { productModelId: f.productModelId } } } : {}), ...(f.status ? { AND: [stateFilters[f.status]] } : {}) };
  const [total, rows] = await db.$transaction([db.productionOrder.count({ where }), db.productionOrder.findMany({ where, include: { customer: true, purpose: true, allocatedUnits: { select: { status: true, productSnapshot:true } } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: exporting ? 0 : (f.page - 1) * 50, take: exporting ? 10000 : 50 })]);
  return { total, page: f.page, items: rows.map(o => ({ ...o, units:o.allocatedUnits, status: orderStatus(o.allocatedUnits.map(u => u.status)), unitCount: o.allocatedUnits.length, productModels:[...new Set(o.allocatedUnits.map(u=>(u.productSnapshot as {partNumber:string}).partNumber))] })) };
}
export async function editUnit(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = unitEditSchema.parse(input);
  return productionMutation("production.manage", async (tx, actorId) => {
    const unit = await tx.productionUnit.findUnique({ where: { id } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    if (unit.revision !== data.expectedRevision) throw new AppError("دستگاه تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    if (["CANCELLED", "DELIVERED"].includes(unit.status)) throw new AppError("این دستگاه در وضعیت فعلی قابل ویرایش نیست.");
    const after = await tx.productionUnit.update({ where: { id }, data: { ...(data.customerSerial!==undefined?{customerSerial:data.customerSerial||null}:{}), ipmiIp: data.ipmiIp, internalIp: data.internalIp, notes: data.notes, revision: { increment: 1 } } });
    await recordEvent(tx, actorId, unit, unit.orderId, "METADATA_UPDATED", data.reason, { customerSerial:unit.customerSerial, ipmiIp: unit.ipmiIp, internalIp: unit.internalIp, notes: unit.notes }, { customerSerial:after.customerSerial, ipmiIp: after.ipmiIp, internalIp: after.internalIp, notes: after.notes }); await bumpOrders(tx, [unit.orderId, unit.currentOrderId]); return after;
  });
}
export async function editOrder(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = orderEditSchema.parse(input);
  return productionMutation("production.manage", async (tx, actorId) => {
    const order = await tx.productionOrder.findUnique({ where: { id }, include: { allocatedUnits: { select: { status: true } } } });
    if (!order) throw new AppError("سفارش پیدا نشد.", 404);
    if (order.revision !== data.expectedRevision) throw new AppError("سفارش تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    if (["COMPLETED", "CANCELLED"].includes(orderStatus(order.allocatedUnits.map(u => u.status)))) throw new AppError("سفارش نهایی‌شده قابل ویرایش نیست.");
    const result = await tx.productionOrder.update({ where: { id }, data: { priority: data.priority, dueAt: data.dueAt || null, notes: data.notes, revision: { increment: 1 } } });
    await recordEvent(tx, actorId, null, id, "ORDER_UPDATED", data.reason, { priority: order.priority, dueAt: order.dueAt, notes: order.notes }, { priority: result.priority, dueAt: result.dueAt, notes: result.notes }); return { id };
  });
}
async function stateChange(tx: Tx, actorId: string, unit: ProductionUnit, action: string, reason: string) {
  let status: string; try { status = transition(unit.status, action, unit.pausedFromStatus); } catch (e) { throw new AppError((e as Error).message); }
  if (action === "START" && !await tx.productionOrderFile.count({ where: { orderId: unit.orderId } })) throw new AppError("ابتدا فرم سفارش تولید را بارگذاری کنید.");
  if (action === "DELIVER") {
    if (!unit.customerId || unit.unitType === "DAE" && !unit.parentId) throw new AppError("مشتری و والد DAE باید مشخص باشند.");
    if (unit.parentId) { const parent = await tx.productionUnit.findUnique({ where: { id: unit.parentId } }); if (!parent || !["WAREHOUSE", "DELIVERED"].includes(parent.status)) throw new AppError("DPE والد هنوز آماده تحویل نیست."); }
    if (unit.unitType === "DPE" && await tx.productionUnit.count({ where: { parentId: unit.id, status: { notIn: ["WAREHOUSE", "DELIVERED", "CANCELLED"] } } })) throw new AppError("همه DAEهای فعال باید آماده تحویل باشند.");
  }
  const after = await tx.productionUnit.update({ where: { id: unit.id }, data: { status, pausedFromStatus: action === "PAUSE" ? unit.status : null, ...(action === "START" && !unit.productionStartedAt ? { productionStartedAt: new Date() } : {}), ...(action === "DELIVER" ? { deliveredAt: new Date() } : {}), ...(action === "RETURN" ? { returnedAt: new Date() } : {}), revision: { increment: 1 } } });
  await recordEvent(tx, actorId, unit, unit.orderId, action, reason, { status: unit.status }, { status, productionStartedAt: after.productionStartedAt?.toISOString(), deliveredAt: after.deliveredAt?.toISOString(), returnedAt: after.returnedAt?.toISOString() }); return after;
}
export async function unitAction(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = actionSchema.parse(input);
  return productionMutation(data.action === "START" ? "production.manage" : "production.control", async (tx, actorId) => {
    const unit = await tx.productionUnit.findUnique({ where: { id } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    if (unit.revision !== data.expectedRevision) throw new AppError("دستگاه تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    const affectedOrders = [unit.orderId, unit.currentOrderId];
    if (data.action === "TRANSFER" || data.action === "ALLOCATE") {
      if (["CANCELLED","DELIVERED"].includes(unit.status)) throw new AppError("ابتدا وضعیت دستگاه را بررسی کنید.");
      const destination = data.action === "TRANSFER" && data.targetOrderId ? await tx.productionOrder.findUnique({where:{id:data.targetOrderId},include:{customer:true,purpose:true}}) : null;
      if (data.action === "TRANSFER" && (!destination || !data.customerId || destination.customerId !== data.customerId || !destination.customer?.active || !destination.purpose.active)) throw new AppError("سفارش معتبر مشتری انتخاب‌شده را مشخص کنید.");
      const purpose = destination?.purpose ?? (data.purposeId ? await tx.productionPurpose.findUnique({where:{id:data.purposeId}}) : null);
      if (!purpose?.active || (!destination && !["EXHIBITION","PREPRODUCTION","INTERNAL_USE","CUSTOMER_TEST"].includes(purpose.code))) throw new AppError("هدف تخصیص معتبر را انتخاب کنید.");
      const allocation = {currentOrderId:destination?.id ?? null,customerId:destination?.customerId ?? null,purposeId:purpose.id};
      if (destination && destination.id === unit.currentOrderId) throw new AppError("سفارش مقصد با سفارش فعلی یکسان است.");
      if (unit.unitType === "DAE" && !unit.parentId && (allocation.customerId || purpose.code !== "PREPRODUCTION")) throw new AppError("ابتدا DAE را به دستگاه DPE مناسب متصل کنید.");
      if (unit.parentId) { const parent = await tx.productionUnit.findUnique({where:{id:unit.parentId}}); if (!parent || parent.currentOrderId !== allocation.currentOrderId || parent.customerId !== allocation.customerId || parent.purposeId !== allocation.purposeId) throw new AppError("تخصیص یا انتقال DAE متصل را از دستگاه DPE انجام دهید."); }
      const targets = [unit,...await tx.productionUnit.findMany({where:{parentId:unit.id}})];
      if (targets.some(t=>t.status==="DELIVERED")) throw new AppError("ابتدا بازگشت دستگاه تحویل‌شده را ثبت کنید.");
      for (const target of targets) {
        await tx.productionUnit.update({where:{id:target.id},data:{...allocation,customerAssignedAt:allocation.customerId ? new Date() : null,revision:{increment:1}}});
        const before={currentOrderId:target.currentOrderId,customerId:target.customerId,purposeId:target.purposeId};
        for (const orderId of new Set([target.orderId,target.currentOrderId,allocation.currentOrderId])) if(orderId) await recordEvent(tx,actorId,orderId===target.orderId?target:null,orderId,data.action,data.reason,before,{...allocation,identifier:target.identifier});
        affectedOrders.push(target.orderId,target.currentOrderId,allocation.currentOrderId);
      }
    } else if (data.action === "ASSIGN") {
      if (["CANCELLED", "DELIVERED"].includes(unit.status)) throw new AppError("برای تغییر مشتری، دستگاه ابتدا باید قابل پردازش باشد.");
      if (!data.customerId || !data.purposeId) throw new AppError("مشتری و هدف تولید جدید را انتخاب کنید.");
      if (!await tx.customer.count({ where: { id: data.customerId, active: true } }) || !await tx.productionPurpose.count({ where: { id: data.purposeId, active: true } })) throw new AppError("مشتری یا هدف تولید فعال نیست.");
      const targets = [unit, ...await tx.productionUnit.findMany({ where: { parentId: unit.id } })];
      if (targets.some(t => t.status === "DELIVERED")) throw new AppError("ابتدا بازگشت دستگاه‌های تحویل‌شده را ثبت کنید.");
      if (unit.unitType === "DAE") { const parent = unit.parentId ? await tx.productionUnit.findUnique({ where: { id: unit.parentId } }) : null; if (!parent || parent.customerId !== data.customerId) throw new AppError("ابتدا DAE را به DPE همین مشتری متصل کنید یا تخصیص را از DPE انجام دهید."); }
      for (const target of targets) {
        await tx.productionUnit.update({ where: { id: target.id }, data: { customerId: data.customerId, purposeId: data.purposeId, customerAssignedAt: new Date(), revision: { increment: 1 } } });
        await recordEvent(tx, actorId, target, target.orderId, "CUSTOMER_ASSIGNED", data.reason, { customerId: target.customerId, purposeId: target.purposeId }, { customerId: data.customerId, purposeId: data.purposeId }); affectedOrders.push(target.orderId);
      }
    } else if (data.action === "REPARENT") {
      if (unit.unitType !== "DAE" || ["CANCELLED", "DELIVERED"].includes(unit.status) || data.parentId === undefined) throw new AppError("تغییر والد در این وضعیت مجاز نیست.");
      const parent = data.parentId ? await tx.productionUnit.findUnique({ where: { id: data.parentId } }) : null;
      const purpose = await tx.productionPurpose.findUnique({ where: { id: unit.purposeId } });
      const adoptingCustomer = !!parent && parent.customerId !== unit.customerId && unit.customerId === null && purpose?.code === "PREPRODUCTION";
      if (data.parentId && (!parent || parent.unitType !== "DPE" || parent.status === "CANCELLED" || parent.customerId !== unit.customerId && !adoptingCustomer)) throw new AppError("والد باید DPE معتبر همین مشتری باشد.");
      if (!parent) { const purpose = await tx.productionPurpose.findUnique({ where: { id: unit.purposeId } }); if (purpose?.code !== "PREPRODUCTION" || unit.customerId || unit.status === "WAREHOUSE") throw new AppError("جداکردن والد فقط در پیش‌تولید بدون مشتری مجاز است."); }
      if (unit.parentId === data.parentId) throw new AppError("والد جدید با والد فعلی یکسان است.");
      const expansionNumber = parent ? await nextExpansion(tx, parent.id, actorId, unit, data.reason) : null;
      await tx.productionUnit.update({ where: { id }, data: { parentId: data.parentId, expansionNumber, ...(adoptingCustomer ? { customerId: parent!.customerId, purposeId: parent!.purposeId, customerAssignedAt: new Date() } : {}), revision: { increment: 1 } } });
      if (unit.parentId) { const oldParent = await tx.productionUnit.update({ where: { id: unit.parentId }, data: { revision: { increment: 1 } } }); await recordEvent(tx, actorId, oldParent, oldParent.orderId, "EXPANSION_UNLINKED", data.reason, { childId: unit.id }, {}); affectedOrders.push(oldParent.orderId); }
      await recordEvent(tx, actorId, unit, unit.orderId, "PARENT_CHANGED", data.reason, { parentId: unit.parentId, expansionNumber: unit.expansionNumber }, { parentId: data.parentId, expansionNumber });
      if (adoptingCustomer) await recordEvent(tx, actorId, unit, unit.orderId, "CUSTOMER_ASSIGNED", data.reason, { customerId: unit.customerId, purposeId: unit.purposeId }, { customerId: parent!.customerId, purposeId: parent!.purposeId });
    } else {
      await stateChange(tx, actorId, unit, data.action, data.reason);
      if (data.action === "RETURN" && unit.unitType === "DPE") for (const child of await tx.productionUnit.findMany({ where: { parentId: unit.id, status: "DELIVERED" } })) { await stateChange(tx, actorId, child, "RETURN", data.reason); affectedOrders.push(child.orderId); }
    }
    await bumpOrders(tx, affectedOrders); return { id };
  });
}
export async function orderAction(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = actionSchema.parse(input);
  if (!["PAUSE", "RESUME", "CANCEL"].includes(data.action)) throw new AppError("عملیات سفارش معتبر نیست.");
  return productionMutation("production.control", async (tx, actorId) => {
    const order = await tx.productionOrder.findUnique({ where: { id }, include: { allocatedUnits: true } }); if (!order) throw new AppError("سفارش پیدا نشد.", 404);
    if (order.revision !== data.expectedRevision) throw new AppError("سفارش تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    const targets = order.allocatedUnits.filter(u => data.action === "RESUME" ? u.status === "PAUSED" : data.action === "PAUSE" ? ["WAITING", "IN_PRODUCTION", "RETURNED"].includes(u.status) : u.status !== "CANCELLED");
    if (!targets.length) throw new AppError("دستگاهی برای این عملیات وجود ندارد.");
    for (const unit of targets) await stateChange(tx, actorId, unit, data.action, data.reason);
    await recordEvent(tx, actorId, null, id, `ORDER_${data.action}`, data.reason, undefined, { units: targets.map(t => t.identifier) }); await bumpOrders(tx, [id,...targets.map(t=>t.orderId)]); return { id, affected: targets.length };
  });
}
export async function savePurpose(input: unknown, id?: string) {
  const data = purposeSchema.parse(input); data.requiresCustomer = purposeNeedsCustomer(data); if (id) z.string().uuid().parse(id);
  return productionMutation("catalog.manage", async (tx, actorId) => {
    if (id) { const before = await tx.productionPurpose.findUnique({ where: { id } }); if (!before) throw new AppError("هدف تولید پیدا نشد.", 404); if (before.code !== data.code) throw new AppError("کد هدف تولید قابل تغییر نیست."); return tx.productionPurpose.update({ where: { id }, data }); }
    return tx.productionPurpose.create({ data: { ...data, createdById: actorId } });
  });
}
export async function getIdentifierSettings() { await requireActor("settings.manage"); return numbering(getDb()); }
export async function saveIdentifierSettings(input: unknown) {
  const data = z.object({ config: identifierConfigSchema, reason: z.string().trim().min(3).max(3000) }).parse(input);
  return productionMutation("settings.manage", async (tx, actorId) => { const before = await identifierConfig(tx); await tx.systemSetting.upsert({ where: { key: "unitIdentifiers" }, create: { key: "unitIdentifiers", value: data.config }, update: { value: data.config } }); await tx.auditEvent.create({ data: { actorId, action: "IDENTIFIER_SETTINGS_CHANGED", entity: "SystemSetting", entityId: "unitIdentifiers", before, after: { ...data.config, reason: data.reason } } }); return data.config; });
}
export async function advanceCounter(input: unknown) {
  const data = z.object({ expectedLastValue: z.number().int().min(0), nextValue: z.number().int().min(1), confirmGap: z.literal(true), reason: z.string().trim().min(3).max(3000) }).parse(input);
  return productionMutation("settings.manage", async (tx, actorId) => {
    const current = await numbering(tx); if (data.expectedLastValue !== current.last) throw new AppError("شمارنده تغییر کرده است؛ دوباره بررسی کنید.", 409);
    if (data.nextValue <= current.last + 1 || data.nextValue >= 10 ** current.config.sequenceWidth) throw new AppError("شماره بعدی باید جلوتر از شمارنده فعلی و داخل ظرفیت الگو باشد.");
    await tx.unitIdentifierCounter.upsert({ where: { year: current.year }, create: { year: current.year, lastValue: data.nextValue - 1 }, update: { lastValue: data.nextValue - 1 } });
    await tx.auditEvent.create({ data: { actorId, action: "IDENTIFIER_COUNTER_ADVANCED", entity: "UnitIdentifierCounter", entityId: String(current.year), before: { lastValue: current.last }, after: { nextValue: data.nextValue, reason: data.reason } } }); return { nextValue: data.nextValue };
  });
}
