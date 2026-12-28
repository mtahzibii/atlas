import { disabledEditions, editionKey } from "../catalog/editions";
import { audit as auditEdition } from "../audit/service";
import { canReceiveInWarehouse } from "./policy";
import { defaultOrders, defaultUnits, filterOptions } from "./list-queries";
import { ensureAvailable, retiredIds } from "@/modules/catalog/retirement";
import { accountAccess } from "@/modules/auth/access";
import { sortDirection } from "@/lib/list-sort";
import { completed, dependenciesReady, type StepDefinition } from "../workflow/policy";
import { paginationSchema } from "@/lib/pagination";
import { resolveBomRows } from "@/modules/catalog/service";
import { createWorkflow, receiveOrderForm } from "@/modules/workflow/provision";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { jalaliInput } from "@/lib/date";
import type { Prisma, ProductionUnit } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { transactionLock } from "@/lib/transaction-lock";
import { setAuditActor } from "@/modules/audit/service";
import { requireActor } from "@/modules/auth/service";
import type { Permission } from "@/modules/auth/policy";
import type { OrderPreview } from "./types";
import { bomRowSchema, type BomSnapshotRow } from "@/modules/catalog/schemas";
import { canAllocateWithoutOrder, cancellationAllocationsSchema, actionSchema, createOrderSchema, identifierConfigSchema, identifierDefaults, jalaliYear, orderEditSchema, orderSchema, orderStatus, purposeSchema, purposeNeedsCustomer, transition, unitEditSchema, daeIdentifier, unitIdentifier, unitStatuses } from "./policy";
type Tx = Prisma.TransactionClient;
const orderCancellation = { action: "ORDER_CANCEL", unitId: null } satisfies Prisma.ProductionEventWhereInput;
const cancellationMarker = { where: orderCancellation, select: { id: true }, take: 1 } as const;
const actorSelect = { id: true, displayName: true };
export async function productionMutation<T>(permission: Permission | "parts.proposal", work: (tx: Tx, actorId: string, roleCodes: string[]) => Promise<T>) {
  const actor = await requireActor(permission==="parts.proposal" ? undefined : permission);
  return getDb().$transaction(async tx => {
    await transactionLock(tx, "atlas:admin-write");
    const user = await tx.user.findUnique({ where: { id: actor.id }, include: { roles: { include: { role: true } } } });
    if (!user?.active || permission!=="parts.proposal" && !accountAccess(user).permissions.includes(permission)) throw new AppError("دسترسی این عملیات را ندارید.", 403);
    await setAuditActor(tx, actor.id); return work(tx, actor.id, accountAccess(user).roleCodes);
  }, { timeout: 60000 });
}
async function editions(tx:Tx) {
  const disabled=await disabledEditions(tx);
  const versions=await tx.bomVersion.groupBy({by:["version"],where:{customerId:null,orderReference:"",id:{notIn:await retiredIds(tx,"boms")}},_count:true});
  const counts=new Map(versions.map(v=>[v.version,v._count]));
  return [...new Set([1,2,...counts.keys(),...disabled])].sort((a,b)=>a-b).map(version=>({
    version, count:counts.get(version)??0, active:!disabled.includes(version)
  }));
}
export async function editionSettings(){
  const actor=await requireActor("settings.manage");
  if(!actor.roleCodes.includes("ADMIN"))throw new AppError("فقط مدیر سامانه مجاز است.",403);
  return editions(getDb());
}
export async function changeEdition(input:unknown){
  const {version,active}=z.strictObject({version:z.number().int().positive(),active:z.boolean()}).parse(input);
  return productionMutation("settings.manage",async(tx,actorId,roles)=>{
    if(!roles.includes("ADMIN"))throw new AppError("فقط مدیر سامانه مجاز است.",403);
    const all=await editions(tx);
    if(!all.some(e=>e.version===version))throw new AppError("نسخه یافت نشد.",404);
    const value=all.filter(e=>e.version===version?!active:!e.active).map(e=>e.version);
    await tx.systemSetting.upsert({where:{key:editionKey},create:{key:editionKey,value},update:{value}});
    await auditEdition(tx,actorId,"LOM_VISIBILITY","SystemSetting",editionKey,all.filter(e=>!e.active).map(e=>e.version),value);
    return all.map(e=>e.version===version?{...e,active}:e);
  });
}
export async function identifierConfig(tx: Tx = getDb()) {
  const setting = await tx.systemSetting.findUnique({ where: { key: "unitIdentifiers" } });
  return setting ? identifierConfigSchema.parse(setting.value) : identifierDefaults;
}
export function deviceLabelSerial(model: string, createdAt: Date, sequence: number, config=identifierDefaults) {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit"
  }).formatToParts(createdAt);
  const year = parts.find(part => part.type === "year")!.value;
  const month = parts.find(part => part.type === "month")!.value;
  return config.serialTemplate.replace("{model}",model).replace("{year}",year).replace("{month}",month).replace("{sequence}",String(sequence).padStart(config.serialWidth,"0"));
}

async function numbering(tx: Tx) {
  const year = jalaliYear();
  return { year, ...await productionSequence(tx), config: await identifierConfig(tx) };
}

// The counter is a high-water mark. Only an explicit admin advance reserves a gap.
async function productionSequence(tx: Tx) {
  const [{ issued, high, reserved }] = await tx.$queryRaw<{issued:number;high:number;reserved:number}[]>`
    SELECT COALESCE(MAX("identifierSequence") FILTER (WHERE "deletedAt" IS NULL),0) issued,
      COALESCE((SELECT MAX("lastValue") FROM "UnitIdentifierCounter"),0) high,
      COALESCE((SELECT ("after"->>'nextValue')::int-1 FROM "AuditEvent"
        WHERE action='IDENTIFIER_COUNTER_ADVANCED' ORDER BY "createdAt" DESC LIMIT 1),0) reserved
    FROM "ProductionUnit"`;
  const last = Math.max(issued,reserved);
  return {last,issued,high,hasGap:last>issued};
}
export async function productionFilters() {
  const actor = await requireActor();
  const db = getDb();
  return { ...await filterOptions(db), canDelete: actor.roleCodes.includes("ADMIN"), canManage: actor.permissions.includes("production.manage") };
}

function productionAccess(actor: Awaited<ReturnType<typeof requireActor>>) {
  return {
    canDelete: actor.roleCodes.includes("ADMIN"),
    canDeliver:actor.permissions.includes("production.delivery") || actor.permissions.includes("production.control"),
    canEditSummary:actor.permissions.includes("production.summary"),
    canEditLabel: actor.roleCodes.some(code => code === "ADMIN" || code === "MANAGER"),
    canManage: actor.permissions.includes("production.manage"),
    canControl: actor.permissions.includes("production.control"),
    canConfigure: actor.permissions.includes("settings.manage"),
    canCatalog: actor.permissions.includes("catalog.manage")
  };
}

export async function productionOptions() {
  const actor = await requireActor();
  const [options,sequence] = await Promise.all([readLookups(actor,true), productionSequence(getDb())]);
  return {...options,nextProductionId:sequence.last+1};
}

export async function productionLookups() {
  return readLookups(await requireActor(),false);
}

async function readLookups(actor: Awaited<ReturnType<typeof requireActor>>, full:boolean) {
  const db = getDb();
  const [purposes, customers, products, boms, parents, orders] = await Promise.all([
    db.productionPurpose.findMany({ orderBy: { name: "asc" } }), db.customer.findMany({ orderBy: { name: "asc" },select:{id:true,name:true,code:true,abbreviation:true,address:full,activity:full,website:full,description:full,active:true} }),
    full ? db.productModel.findMany({ orderBy: { partNumber: "asc" } }) : [],
    full ? Promise.all([retiredIds(db,"boms"),disabledEditions(db)]).then(([ids,disabled])=>db.bomVersion.findMany({ where:{version:{notIn:disabled},id:{notIn:ids},customerId:null,orderReference:""}, select: { id: true, productModelId: true, version: true, customerId: true, orderReference: true }, orderBy: { version: "desc" } })) : [],
    db.productionUnit.findMany({ where: { unitType: "DPE", status: { not: "CANCELLED" } }, select: { id: true, identifier: true, identifierSequence: true, customerId: true, status: true }, orderBy: { createdAt: "desc" } }),
    db.productionOrder.findMany({ select:{id:true,number:true,customerId:true,events:cancellationMarker,purpose:{select:{active:true}}}, orderBy:{createdAt:"desc"} }),
  ]);
  const configured=new Set(boms.map(b=>b.productModelId));
  return { orders: orders.map(({ events, purpose, ...order }) => ({ ...order, canReceiveTransfer: purpose.active && !events.length })), purposes: purposes.map(p => ({ ...p, requiresCustomer: purposeNeedsCustomer(p) })), customers, products:products.filter(p=>configured.has(p.id)), boms, parents, ...productionAccess(actor) };
}
export async function productionBom(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  await ensureAvailable(getDb(),"boms",id);
  const bom = await getDb().bomVersion.findUnique({ where: { id }, select: { id: true, productModelId: true, version: true, rows: true,customerId:true,orderReference:true } });
  if (!bom || (await disabledEditions(getDb())).includes(bom.version) || bom.customerId || bom.orderReference) throw new AppError("لیست قطعات پیدا نشد.", 404);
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
  if (existing) { if (await tx.productionEvent.count({ where: { ...orderCancellation, orderId: existing.id } }) || existing.customerId !== data.customerId || existing.purposeId !== data.purposeId || await tx.productionUnit.count({ where: { orderId: existing.id, status: { not: "CANCELLED" } } }) === 0) throw new AppError("افزودن دستگاه به این سفارش مجاز نیست."); data.number = existing.number; data.priority = existing.priority as typeof data.priority; data.notes=existing.notes;data.dueAt=existing.dueAt ?? ""; }
  data.productionNumber=existing ? existing.productionNumber ?? data.productionNumber : data.productionNumber || data.number;
  if(!existing?.productionNumber && data.productionNumber && await tx.productionOrder.count({where:{productionNumber:data.productionNumber,deletedAt:null}}))
    throw new AppError("شماره سفارش تولید قبلاً ثبت شده است.",409);
  const automaticNumber=!existing;
  if(!existing)data.number="";
  data.number ||= "ORD-"+numbers.year+"-"+String(data.lines[0].productionId ?? numbers.last+1).padStart(6,"0");
  const duplicate = await tx.productionOrder.findFirst({ where: { number: data.number } });
  if(duplicate && automaticNumber){
    // A unit can be removed while its original order stays active.
    const base=data.number;
    const used=new Set((await tx.productionOrder.findMany({where:{number:{startsWith:base+"-"}},select:{number:true}})).map(o=>o.number));
    let suffix=2;
    while(used.has(base+"-"+suffix))suffix++;
    data.number=base+"-"+suffix;
  } else if (duplicate && duplicate.id !== existing?.id) throw new AppError("شناسه سفارش قبلاً ثبت شده است.",409);
  const plans: { id: string; identifier: string; sequence: number; line: number; ordinal: number; productModelId: string; bomVersionId: string; unitType: string; snapshot: Prisma.InputJsonObject; parentId: string | null }[] = [];
  const disabled=await disabledEditions(tx);
  const lineSnapshots: OrderPreview["lines"] = [];
  for (const [index, line] of data.lines.entries()) {
    const product = await tx.productModel.findUnique({ where: { id: line.productModelId } });
    await ensureAvailable(tx,"boms",line.bomVersionId);
    const bom = await tx.bomVersion.findUnique({ where: { id: line.bomVersionId } });
    if (!product?.active || !bom || bom.productModelId !== product.id) throw new AppError(`مدل و نسخه LOM ردیف ${index + 1} معتبر نیست.`);
    if(disabled.includes(bom.version))throw new AppError("این نسخه LOM غیرفعال شده است. نسخه دیگری انتخاب کنید.",409);
    if (bom.customerId || bom.orderReference) throw new AppError("نسخه استاندارد LOM را انتخاب کنید.");
    if (product.unitType === "DPE" && (line.parentUnitId || line.parentLineIndex !== null)) throw new AppError("شاسی DPE نمی‌تواند والد داشته باشد.");
    lineSnapshots.push({ position: index, quantity: line.quantity, product: { id: product.id, name: product.name, partNumber: product.partNumber, family: product.family, unitType: product.unitType, chassisBrand: product.chassisBrand, controllerModel: product.controllerModel, description: product.description }, bom: { id: bom.id, version: bom.version, customized: false, rows: line.customRows ? await resolveBomRows(tx, line.customRows) : bom.rows as unknown as BomSnapshotRow[] } });
    for (let ordinal = 0; ordinal < line.quantity; ordinal++) {
      const selected = line.productionId === undefined ? sequence + 1 : line.productionId + ordinal;
      sequence = Math.max(sequence, selected);
      let identifier: string; try { identifier = unitIdentifier(product, numbers.year, selected, numbers.config); } catch (e) { throw new AppError((e as Error).message); }
      plans.push({ id: randomUUID(), identifier, sequence: selected, line: index, ordinal, productModelId: product.id, bomVersionId: bom.id, unitType: product.unitType, parentId: line.parentUnitId, snapshot: { ...(line.customRows ? { orderParts: lineSnapshots[index].bom.rows as unknown as Prisma.InputJsonArray } : {}), name: product.name, partNumber: product.partNumber, family: product.family, unitType: product.unitType, chassisBrand: product.chassisBrand, controllerModel: product.controllerModel } });
    }
  }
  for (const p of plans.filter(p => p.unitType === "DAE")) {
    const line = data.lines[p.line];
    if (line.parentLineIndex !== null) {
      const parent = plans.find(other => other.line === line.parentLineIndex && other.ordinal === line.parentUnitIndex);
      if (!parent || parent.unitType !== "DPE") throw new AppError("والد همان سفارش باید یک دستگاه DPE معتبر باشد.");
      p.parentId = parent.id;
      p.identifier = daeIdentifier(p.identifier, parent.identifier);
    } else if (p.parentId) {
      const parent = await tx.productionUnit.findUnique({ where: { id: p.parentId } });
      if (!parent || parent.unitType !== "DPE" || parent.status === "CANCELLED" || parent.customerId !== data.customerId || !!data.customerName && !customer) throw new AppError("والد باید DPE معتبر با همان مشتری باشد.");
      p.identifier = daeIdentifier(p.identifier, parent.identifier);
    }
    if (!p.parentId && (purpose.code !== "PREPRODUCTION" || data.customerId || data.customerName)) throw new AppError("DAE بدون والد فقط برای پیش‌تولید بدون مشتری مجاز است.");
  }
  const ids = plans.map(p=>p.sequence);
  if(new Set(ids).size!==ids.length) throw new AppError("شناسه تولید دستگاه‌ها باید متفاوت باشد.");
  // Deleted rows keep their audit history but no longer reserve a number.
  const [duplicateId] = await tx.$queryRaw<{identifierSequence:number}[]>`SELECT "identifierSequence" FROM "ProductionUnit" WHERE "deletedAt" IS NULL AND "identifierSequence"=ANY(${ids}::int[]) LIMIT 1`;
  if(duplicateId) throw new AppError("شناسه تولید "+duplicateId.identifierSequence+" قبلاً ثبت شده است.",409);
  if (new Set(plans.map(p => p.identifier)).size !== plans.length || await tx.productionUnit.count({ where: { identifier: { in: plans.map(p => p.identifier) } } })) throw new AppError("شناسه پیشنهادی تکراری است؛ تنظیم الگو را بررسی کنید.", 409);
  return { plans, numbers, lineSnapshots, customer, purpose, existing };
}
export async function previewOrder(input: unknown) {
  const data = orderSchema.parse(input);
  return productionMutation("production.manage", async tx => {
    const plan = await planOrder(tx, data);
    const parents = await tx.productionUnit.findMany({ where: { id: { in: [...new Set(plan.plans.flatMap(p => p.parentId ? [p.parentId] : []))] } }, select: { id: true, identifier: true, identifierSequence: true } });
    return {
      generatedAt: new Date().toISOString(),
      order: { number: data.number, productionNumber:data.productionNumber, priority: data.priority, dueAt: data.dueAt ? data.dueAt.toISOString() : null, notes: data.notes, purpose: { code: plan.purpose.code, name: plan.purpose.name }, customer: plan.customer ? { id: plan.customer.id, name: plan.customer.name, code: plan.customer.code, description: plan.customer.description, abbreviation:plan.customer.abbreviation,address:plan.customer.address,activity:plan.customer.activity,website:plan.customer.website,logoData:plan.customer.logoData,isNew: false } : null },
      lines: plan.lineSnapshots, year: plan.numbers.year, hasGap: plan.numbers.hasGap,
      warnings: plan.numbers.hasGap ? [`شماره بعدی ${plan.numbers.last + 1} است؛ آخرین شماره صادرشده ${plan.numbers.issued} بوده است.`] : [],
      units: plan.plans.map(p => ({ identifier: p.identifier, sequence: p.sequence, line: p.line, ordinal: p.ordinal, unitType: p.unitType, product: String(p.snapshot.partNumber), parentId: p.parentId, parentIdentifier: plan.plans.find(other => other.id === p.parentId)?.identifier ?? parents.find(other => other.id === p.parentId)?.identifier ?? null })),
    } satisfies OrderPreview;
  });
}
function visibleEvents<T extends {action:string;reason:string}>(events:T[]){
  return events.map(event=>["WORKFLOW_APPROVE","WORKFLOW_REJECT","WORKFLOW_RESET","PARTS_PLAN_APPROVE","PARTS_PLAN_REJECT"].includes(event.action)
    ? {...event,reason:""} : event);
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
  return productionMutation("production.manage", (tx,actorId)=>createOrderInTransaction(tx,actorId,data));
}
export async function createOrderInTransaction(tx:Tx, actorId:string, data:z.output<typeof createOrderSchema>){
    const { plans, numbers, existing } = await planOrder(tx, data.order);
    if (JSON.stringify(plans.map(p => p.identifier)) !== JSON.stringify(data.expectedIdentifiers)) throw new AppError("شناسه‌های پیشنهادی تغییر کرده‌اند؛ پیش‌نمایش تازه را بررسی و تأیید کنید.", 409);
    if (numbers.hasGap && !data.acknowledgeGaps) throw new AppError("هشدار فاصله شمارنده را تأیید کنید.");
    const order = existing ?? await tx.productionOrder.create({ data: { number: data.order.number, productionNumber:data.order.productionNumber || null, customerId: data.order.customerId, purposeId: data.order.purposeId, priority: data.order.priority, dueAt: data.order.dueAt || null, notes: data.order.notes, createdById: actorId } });
    if(existing && !existing.productionNumber && data.order.productionNumber){
      await tx.productionOrder.update({where:{id:existing.id},data:{productionNumber:data.order.productionNumber}});
      await recordEvent(tx,actorId,null,existing.id,"ORDER_NUMBER","ثبت شماره سفارش تولید",undefined,{number:data.order.productionNumber});
    }
    const lines = [];
    const offset = existing ? (await tx.productionOrderLine.aggregate({where:{orderId:order.id},_max:{position:true}}))._max.position! + 1 : 0;
    for (const [index, line] of data.order.lines.entries()) {
      lines.push(await tx.productionOrderLine.create({data:{orderId:order.id,position:index+offset,productModelId:line.productModelId,bomVersionId:line.bomVersionId,quantity:line.quantity}}));
    }
    const existingForm = data.order.existingOrderId ? await tx.productionOrderFile.findFirst({where:{orderId:order.id},orderBy:{version:"desc"}}) : null;
    for (const p of [...plans.filter(p => p.unitType === "DPE"), ...plans.filter(p => p.unitType === "DAE")]) {
      const expansionNumber = p.parentId ? await nextExpansion(tx, p.parentId, actorId, { id: p.id, identifier: p.identifier, orderId: order.id }, "افزودن DAE از سفارش تولید") : null;
      const createdAt = new Date();
      const unit = await tx.productionUnit.create({ data: { id: p.id, identifier: p.identifier, identifierYear: numbers.year, identifierSequence: p.sequence, createdAt, customerSerial: deviceLabelSerial(String(p.snapshot.partNumber), createdAt, p.sequence, numbers.config), orderId: order.id, currentOrderId: order.id, orderLineId: lines[p.line].id, ordinal: p.ordinal, productModelId: p.productModelId, bomVersionId: p.bomVersionId, productSnapshot: p.snapshot, unitType: p.unitType, purposeId: data.order.purposeId, customerId: data.order.customerId, customerAssignedAt: data.order.customerId ? new Date() : null, parentId: p.parentId, expansionNumber, createdById: actorId } });
      await createWorkflow(tx, unit, actorId);
      if(existingForm)await receiveOrderForm(tx,order.id,existingForm,unit.id);
      await recordEvent(tx, actorId, unit, order.id, "CREATED", "ایجاد از سفارش تولید", undefined, { identifier: unit.identifier, customerId: unit.customerId, bomVersionId: unit.bomVersionId, parentId: unit.parentId });
    }
    await tx.unitIdentifierCounter.upsert({ where: { year: numbers.year }, create: { year: numbers.year, lastValue: Math.max(numbers.high,numbers.last,...plans.map(p=>p.sequence)) }, update: { lastValue: Math.max(numbers.high,numbers.last,...plans.map(p=>p.sequence)) } });
    if(existing) await bumpOrders(tx,[existing.id]);
    await recordEvent(tx, actorId, null, order.id, existing ? "DEVICES_ADDED" : "ORDER_CREATED", "ثبت سفارش و تأیید شناسه‌ها", undefined, { number: order.number, identifiers: plans.map(p => p.identifier) });
    return { id: order.id, number: order.number, units: plans.map(p => ({ id: p.id, identifier: p.identifier })) };
}
const relationUnit = { customer: true, purpose: true, currentOrder: { select: { id:true, number:true, files:{select:{id:true,name:true},orderBy:{version:"desc"},take:1} } }, order: { select: { id: true, number: true, files: { select: { id: true, name: true }, orderBy: { version: "desc" }, take: 1 } } }, parent: { select: { id: true, identifier: true, identifierSequence: true, status: true } } } satisfies Prisma.ProductionUnitInclude;
const latestWorkflow = {
  orderBy: { cycle: "desc" },
  take: 1,
  select: { cycle:true, steps: { orderBy: { position: "asc" }, select: { id: true, key: true, status: true, definition: true, endedAt:true } } },
} satisfies Prisma.ProductionUnit$workflowsArgs;

function workflowSummary({ workflows }: { workflows: { steps: { id: string; key: string; status: string; definition: Prisma.JsonValue }[] }[] }) {
  const steps = (workflows[0]?.steps ?? []).map(step => ({ ...step, definition: step.definition as StepDefinition }));
  const remaining = steps.filter(step => !completed(step.status));
  const step = remaining.find(item => ["IN_PROGRESS", "PENDING_APPROVAL", "FAILED"].includes(item.status))
    ?? remaining.find(item => dependenciesReady(item.definition, steps))
    ?? remaining[0];
  if (!step) return null;
  const unmet = steps.filter(item => step.definition.dependencies.includes(item.key) && !completed(item.status));
  return { id: step.id, title: step.definition.title, status: step.status, unmet: unmet.map(item => item.definition.title) };
}

export async function unitDetail(id: string) {
  const actor = await requireActor(); z.string().uuid().parse(id);
  const unit = await getDb().productionUnit.findUnique({ where: { id }, include: { ...relationUnit, workflows: latestWorkflow, bomVersion: true, expansions: { where:{deletedAt:null}, select: { id: true, identifier: true, identifierSequence: true, status: true, expansionNumber: true }, orderBy: { expansionNumber: "asc" } }, events: { include: { createdBy: { select: actorSelect } }, orderBy: { createdAt: "asc" } } } });
  if (!unit) throw new AppError("دستگاه پیدا نشد.", 404); const { workflows, ...details } = unit;
  const history=details.events.findLast(e=>e.action==="PRODUCT_EDIT" || e.action==="HISTORY_HARDWARE" || e.action==="HISTORY_IMPORTED")?.after as {chassisBrand?:string;controllerModel?:string}|undefined;
  const snapshot=details.productSnapshot as Prisma.JsonObject;
  const steps=workflows[0]?.steps ?? [];
  const dateCorrection=details.events.findLast(e=>e.action==="HISTORY_DATES" || e.action==="PRODUCT_EDIT")?.after as {start?:string;end?:string;cycle?:number}|undefined;
  const completedAt=dateCorrection?.end && (dateCorrection.cycle??1)===workflows[0]?.cycle ? new Date(dateCorrection.end) : steps.length && steps.every(s=>completed(s.status)) ? steps.reduce<Date|null>((d,s)=>s.endedAt && (!d||s.endedAt>d)?s.endedAt:d,null) : null;
  return { ...details, productionStartedAt:dateCorrection?.start && dateCorrection.cycle===workflows[0]?.cycle ? new Date(dateCorrection.start) : details.productionStartedAt, bomVersion:{...details.bomVersion,rows:snapshot.orderParts ?? details.bomVersion.rows}, events:details.events.filter(event=>event.action!=="PARTS_DRAFT"), access: productionAccess(actor), workflowCycle: workflows[0]?.cycle, completedAt, productSnapshot:{...snapshot,chassisBrand:history?.chassisBrand??snapshot.chassisBrand,controllerModel:history?.controllerModel??snapshot.controllerModel}, labelSerial: details.customerSerial || ((details.productSnapshot as { legacy?: boolean }).legacy ? "" : deviceLabelSerial(String((details.productSnapshot as {partNumber:string}).partNumber), details.createdAt, details.identifierSequence)), workflowFocus: workflowSummary({ workflows }) };
}
export async function orderOverview(id: string) {
  await requireActor();
  z.string().uuid().parse(id);
  const order = await getDb().productionOrder.findUnique({
    where:{id},
    include:{
      customer:{select:{name:true,code:true}}, purpose:true,
      allocatedUnits:{
        where:{deletedAt:null}, orderBy:{identifierSequence:"asc"},
        select:{
          id:true, identifier:true, identifierSequence:true, productSnapshot:true, status:true,
          unitType:true, parentId:true, customer:{select:{name:true}}, parent:relationUnit.parent
        }
      },
      files:{orderBy:{version:"desc"},take:1,select:{id:true,name:true,version:true,size:true,createdAt:true}},
      events:{include:{createdBy:{select:actorSelect},unit:{select:{identifier:true,identifierSequence:true}}},orderBy:{createdAt:"asc"}}
    }
  });
  if(!order) throw new AppError("سفارش پیدا نشد.",404);
  const {allocatedUnits:units,...details}=order;
  return {...details,events:visibleEvents(order.events),units,status:orderStatus(units.map(u=>u.status),order.events.some(e=>e.action==="ORDER_CANCEL" && !e.unitId))};
}

export async function orderDetail(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const order = await getDb().productionOrder.findUnique({ where: { id }, include: { customer: true, purpose: true, createdBy: { select: actorSelect }, lines: { include: { productModel: true, bomVersion: true }, orderBy: { position: "asc" } }, allocatedUnits: { where:{deletedAt:null}, include: relationUnit, orderBy: [{ identifierSequence: "asc" }] }, files: { orderBy: { version: "desc" } }, events: { include: { createdBy: { select: actorSelect }, unit: { select: { identifier: true, identifierSequence: true } } }, orderBy: { createdAt: "asc" } } } });
  if (!order) throw new AppError("سفارش پیدا نشد.", 404); return { ...order, events:visibleEvents(order.events), units: order.allocatedUnits, status: orderStatus(order.allocatedUnits.map(u => u.status), order.events.some(event => event.action === "ORDER_CANCEL" && !event.unitId)) };
}
const filterSchema = z.object({ family:z.string().trim().max(100).optional(), sort: z.string().max(40).optional(), productionId: z.string().regex(/^[0-9۰-۹٠-٩]+$/).transform(value => Number(value.replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16)))).pipe(z.number().int().positive().max(2147483647)).optional(), q: z.string().trim().max(100).default(""), ...paginationSchema.shape, customerId: z.string().uuid().optional(), productModelId: z.string().uuid().optional(), purposeId: z.string().uuid().optional(), status: z.string().max(30).optional() });
export async function listProduction(kind: "orders" | "units", input: unknown, exporting = false, summary = false) {
  await requireActor(); const f = filterSchema.parse(input); const db = getDb();
  if (kind === "units") {
    if (f.status && !unitStatuses.includes(f.status as typeof unitStatuses[number])) throw new AppError("وضعیت دستگاه معتبر نیست.");
    const where: Prisma.ProductionUnitWhereInput = { ...(f.family ? {productSnapshot:{path:["family"],equals:f.family}} : {}), ...(f.productionId ? { identifierSequence: f.productionId } : {}), ...(f.q ? { OR: [{ productSnapshot: { path: ["partNumber"], string_contains: f.q, mode: "insensitive" } }, { identifier: { contains: f.q, mode: "insensitive" } }, { currentOrder: { number: { contains: f.q, mode: "insensitive" } } }] } : {}), ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.productModelId ? { productModelId: f.productModelId } : {}), ...(f.purposeId ? { purposeId: f.purposeId } : {}), ...(f.status ? { status: f.status } : {}) };
    const direction = sortDirection(f.sort, "productionId");
    const paging = {
      where, orderBy: [{ identifierSequence: direction ?? "desc" }, { id: "asc" }],
      skip: exporting ? 0 : (f.page - 1) * f.pageSize, take: exporting ? 10000 : f.pageSize,
    } satisfies Prisma.ProductionUnitFindManyArgs;
    if (summary) {
      const [total, rows] = await Promise.all([
        db.productionUnit.count({where}),
        !exporting && !direction && !Object.keys(where).length
          ? defaultUnits(db,paging.skip,paging.take)
          : db.productionUnit.findMany({
          ...paging,
          select: {
            id: true, identifier: true, identifierSequence: true, status: true, customerSerial: true,
            productSnapshot: true, customer: { select: { name: true } }, purpose: { select: { name: true } },
            currentOrder: { select: { id: true, number: true } },
          },
        }),
      ]);
      // Only open devices show a stage. Read their latest cycles together, in step order.
      const activeIds = rows.filter(row=>!["CANCELLED","WAREHOUSE","DELIVERED"].includes(row.status)).map(row=>row.id);
      type Run = Parameters<typeof workflowSummary>[0]["workflows"][number];
      const runs = activeIds.length ? await db.$queryRaw<(Run & {unitId:string})[]>`
        SELECT latest."unitId", json_agg(json_build_object(
          'id', s.id, 'key', s.key, 'status', s.status, 'definition', s.definition
        ) ORDER BY s.position) AS steps
        FROM (
          SELECT DISTINCT ON ("unitId") id, "unitId" FROM "WorkflowRun"
          WHERE "unitId" = ANY(${activeIds}::text[]) ORDER BY "unitId", cycle DESC
        ) latest JOIN "WorkflowStep" s ON s."runId" = latest.id
        GROUP BY latest."unitId"` : [];
      const focus = new Map(runs.map(run=>[run.unitId,workflowSummary({workflows:[run]})]));
      return {items:rows.map(unit=>({...unit,workflowFocus:focus.get(unit.id)??null})),total,page:f.page};
    }
    const query = db.productionUnit.findMany({ ...paging, include: { ...relationUnit, workflows: latestWorkflow } });
    const [total, items] = await Promise.all([db.productionUnit.count({ where }), query]);
    return { items: items.map(({ workflows, ...unit }) => ({ ...unit, workflowFocus: workflowSummary({ workflows }) })), total, page: f.page };
  }
  const stateFilters: Record<string, Prisma.ProductionOrderWhereInput> = { CANCELLED: { allocatedUnits: { every: { status: "CANCELLED" }, some: {} } }, COMPLETED: { allocatedUnits: { every: { status: { in: ["CANCELLED", "WAREHOUSE", "DELIVERED"] } }, some: { status: { not: "CANCELLED" } } } }, IN_PRODUCTION: { allocatedUnits: { some: { status: { in: ["IN_PRODUCTION", "RETURNED"] } } } }, PAUSED: { allocatedUnits: { some: { status: "PAUSED" }, none: { status: { in: ["IN_PRODUCTION", "RETURNED"] } } } }, WAITING: { OR: [{ allocatedUnits: { none: {} } }, { allocatedUnits: { some: { status: "WAITING" }, none: { status: { in: ["IN_PRODUCTION", "RETURNED", "PAUSED"] } } } }] } };
  if (f.status && !stateFilters[f.status]) throw new AppError("وضعیت سفارش معتبر نیست.");
  const where: Prisma.ProductionOrderWhereInput = { ...(f.q ? { OR: [{ productionNumber: { contains: f.q, mode: "insensitive" } }, { number: { contains: f.q, mode: "insensitive" } }, { allocatedUnits: { some: { identifier: { contains: f.q, mode: "insensitive" } } } }] } : {}), ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.purposeId ? { purposeId: f.purposeId } : {}), ...(f.productModelId ? { allocatedUnits: { some: { productModelId: f.productModelId } } } : {}), ...(f.status === "CANCELLED" ? { AND: [{ OR: [stateFilters.CANCELLED, { events: { some: orderCancellation } }] }] } : f.status ? { AND: [stateFilters[f.status], { events: { none: orderCancellation } }] } : {}) };
  const count = sortDirection(f.sort, "unitCount");
  const orderNumber = sortDirection(f.sort, "orderNumber");
  const paging = {
    where, orderBy: count ? [{ allocatedUnits: { _count: count } }, { id: "asc" }]
      : orderNumber ? [{ number: orderNumber }, { id: "asc" }]
      : [{ createdAt: "desc" }, { id: "asc" }],
    skip: exporting ? 0 : (f.page - 1) * f.pageSize, take: exporting ? 10000 : f.pageSize,
  } satisfies Prisma.ProductionOrderFindManyArgs;
  const relations = {
    events: cancellationMarker,
    allocatedUnits: { where:{deletedAt:null}, select: { status: true, productSnapshot: true } },
  };
  const query = summary && !exporting && !count && !orderNumber && !Object.keys(where).length
    ? defaultOrders(db,paging.skip,paging.take)
    : summary ? db.productionOrder.findMany({
    ...paging,
    select: {
      id: true, number: true, priority: true, createdAt: true, ...relations,
      customer: { select: { name: true, code: true } }, purpose: { select: { name: true } },
    },
  }) : db.productionOrder.findMany({ ...paging, include: { customer: true, purpose: true, ...relations } });
  const [total, rows] = await Promise.all([db.productionOrder.count({ where }), query]);
  const items = rows.map(({ events, allocatedUnits, ...order }) => ({
    ...order,
    ...(summary ? {} : { units: allocatedUnits, allocatedUnits }),
    status: orderStatus(allocatedUnits.map(unit => unit.status), events.length > 0),
    unitCount: allocatedUnits.length,
    productModels: [...new Set(allocatedUnits.map(unit => (unit.productSnapshot as {partNumber:string}).partNumber))],
  }));
  return { total, page: f.page, items };
}
export async function editUnit(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = unitEditSchema.parse(input);
  return productionMutation("production.manage", async (tx, actorId, roles) => {
    if (data.labelSerial !== undefined && !roles.some(code => code === "ADMIN" || code === "MANAGER")) throw new AppError("اجازهٔ ویرایش سریال دستگاه را ندارید.", 403);
    const unit = await tx.productionUnit.findUnique({ where: { id } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    if (unit.revision !== data.expectedRevision) throw new AppError("دستگاه تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    if (["CANCELLED", "DELIVERED"].includes(unit.status)) throw new AppError("این دستگاه در وضعیت فعلی قابل ویرایش نیست.");
    const after = await tx.productionUnit.update({ where: { id }, data: { customerSerial: data.labelSerial, ipmiIp: data.ipmiIp, internalIp: data.internalIp, notes: data.notes, revision: { increment: 1 } } });
    await recordEvent(tx, actorId, unit, unit.orderId, "METADATA_UPDATED", data.reason, { customerSerial:unit.customerSerial, ipmiIp: unit.ipmiIp, internalIp: unit.internalIp, notes: unit.notes }, { customerSerial:after.customerSerial, ipmiIp: after.ipmiIp, internalIp: after.internalIp, notes: after.notes }); await bumpOrders(tx, [unit.orderId, unit.currentOrderId]); return after;
  });
}
export async function editOrder(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = orderEditSchema.parse(input);
  return productionMutation("production.manage", async (tx, actorId) => {
    const order = await tx.productionOrder.findUnique({ where: { id }, include: { events: cancellationMarker, allocatedUnits: { where:{deletedAt:null}, select: { status: true } } } });
    if (!order) throw new AppError("سفارش پیدا نشد.", 404);
    if (order.revision !== data.expectedRevision) throw new AppError("سفارش تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    if (["COMPLETED", "CANCELLED"].includes(orderStatus(order.allocatedUnits.map(u => u.status), order.events.length > 0))) throw new AppError("سفارش نهایی‌شده قابل ویرایش نیست.");
    const result = await tx.productionOrder.update({ where: { id }, data: { priority: data.priority, dueAt: data.dueAt || null, notes: data.notes, revision: { increment: 1 } } });
    await recordEvent(tx, actorId, null, id, "ORDER_UPDATED", data.reason, { priority: order.priority, dueAt: order.dueAt, notes: order.notes }, { priority: result.priority, dueAt: result.dueAt, notes: result.notes }); return { id };
  });
}
async function stateChange(tx: Tx, actorId: string, unit: ProductionUnit, action: string, reason: string, deliveryDate?:Date) {
  let status: string; try { status = action==="DELIVER" && unit.status!=="DELIVERED" ? "DELIVERED" : transition(unit.status, action, unit.pausedFromStatus); } catch (e) { throw new AppError((e as Error).message); }
  if (action === "DELIVER") {
    if (!unit.customerId || unit.unitType === "DAE" && !unit.parentId) throw new AppError("مشتری و والد DAE باید مشخص باشند.");
    if (unit.parentId) { const parent = await tx.productionUnit.findUnique({ where: { id: unit.parentId } }); if (!parent || !["WAREHOUSE", "DELIVERED"].includes(parent.status)) throw new AppError("DPE والد هنوز آماده تحویل نیست."); }
    if (unit.unitType === "DPE" && await tx.productionUnit.count({ where: { parentId: unit.id, status: { notIn: ["WAREHOUSE", "DELIVERED", "CANCELLED"] } } })) throw new AppError("همه DAEهای فعال باید آماده تحویل باشند.");
  }
  const after = await tx.productionUnit.update({ where: { id: unit.id }, data: { status, pausedFromStatus: action === "PAUSE" ? unit.status : null, ...(action === "START" && !unit.productionStartedAt ? { productionStartedAt: new Date() } : {}), ...(action === "DELIVER" ? { deliveredAt: deliveryDate ?? new Date() } : {}), ...(action === "RETURN" ? { returnedAt: new Date() } : {}), revision: { increment: 1 } } });
  await recordEvent(tx, actorId, unit, unit.orderId, action, reason, { status: unit.status }, { status, productionStartedAt: after.productionStartedAt?.toISOString(), deliveredAt: after.deliveredAt?.toISOString(), returnedAt: after.returnedAt?.toISOString() }); return after;
}
const dateField = z.union([z.literal(""),jalaliInput]);
const patchBase = {expectedRevision:z.number().int().nonnegative()};
const summaryPatch = z.strictObject({...patchBase,action:z.literal("SUMMARY"),
  chassisBrand:z.string().trim().max(120), controllerModel:z.string().trim().max(160),
  start:dateField,end:dateField});
const deliveryPatch = z.strictObject({...patchBase,action:z.literal("HANDOFF"),
  status:z.enum(["WAREHOUSE","DELIVERED"]),deliveredAt:jalaliInput.optional(),reason:z.string().trim().max(3000).default("")});
async function updateUnitFields(id:string,data:z.output<typeof summaryPatch>|z.output<typeof deliveryPatch>){
  const actor=await requireActor();
  const permission=data.action==="SUMMARY"?"production.summary":actor.permissions.includes("production.control")?"production.control":"production.delivery";
  return productionMutation(permission,async(tx,actorId)=>{
    const unit=await tx.productionUnit.findFirst({where:{id,deletedAt:null}});
    if(!unit)throw new AppError("دستگاه پیدا نشد.",404);
    if(unit.revision!==data.expectedRevision)throw new AppError("دستگاه تغییر کرده است. صفحه را تازه کنید.",409);
    if(data.action==="SUMMARY"){
      if(data.start && data.end && data.start>data.end)throw new AppError("تاریخ اتمام نمی‌تواند پیش از شروع مونتاژ باشد.");
      const last=await tx.productionEvent.findFirst({where:{unitId:id,action:{in:["HISTORY_HARDWARE","HISTORY_IMPORTED","PRODUCT_EDIT"]}},orderBy:{createdAt:"desc"}});
      const previous=last?.after as Prisma.JsonObject|null;
      const snapshot=unit.productSnapshot as Prisma.JsonObject;
      const cycle=(await tx.workflowRun.findFirst({where:{unitId:id},orderBy:{cycle:"desc"},select:{cycle:true}}))?.cycle;
      const before={chassisBrand:previous?.chassisBrand??snapshot.chassisBrand,controllerModel:previous?.controllerModel??snapshot.controllerModel,start:previous?.start??unit.productionStartedAt,end:previous?.end};
      await tx.productionUnit.update({where:{id},data:{revision:{increment:1}}});
      await recordEvent(tx,actorId,unit,unit.orderId,"PRODUCT_EDIT","ویرایش تولید و محصول",before,
        {chassisBrand:data.chassisBrand,controllerModel:data.controllerModel,start:data.start||null,end:data.end||null,cycle});
    }else{
      const reason=data.reason||"ثبت وضعیت تحویل";
      if(unit.status==="WAREHOUSE" && data.status==="DELIVERED"){
        await stateChange(tx,actorId,unit,"DELIVER",reason,data.deliveredAt);
      }else if(unit.status==="DELIVERED" && data.status==="DELIVERED" && data.deliveredAt){
        await tx.productionUnit.update({where:{id},data:{deliveredAt:data.deliveredAt,revision:{increment:1}}});
        await recordEvent(tx,actorId,unit,unit.orderId,"DELIVERY_DATE",reason,{deliveredAt:unit.deliveredAt},{deliveredAt:data.deliveredAt});
      }else if(canReceiveInWarehouse(unit.status) && data.status==="WAREHOUSE" && !data.deliveredAt){
        if(await tx.productionUnit.count({where:{parentId:id,deletedAt:null,status:"DELIVERED"}}))throw new AppError("ابتدا دستگاه‌های DAE تحویل‌شده را به انبار برگردانید.");
        const returnedAt=unit.status==="DELIVERED"?new Date():unit.returnedAt;
        await tx.productionUnit.update({where:{id},data:{status:"WAREHOUSE",deliveredAt:null,returnedAt,revision:{increment:1}}});
        await recordEvent(tx,actorId,unit,unit.orderId,"SET_STATUS",reason,{status:unit.status,deliveredAt:unit.deliveredAt},{status:"WAREHOUSE",returnedAt});
      }else throw new AppError("تغییر وضعیت تحویل مجاز نیست.");
    }
    await bumpOrders(tx,[unit.orderId,unit.currentOrderId]);
    return {id};
  });
}
export async function unitAction(id: string, input: unknown) {
  z.string().uuid().parse(id);
  const op=(input as {action?:string}|null)?.action;
  if(op==="SUMMARY")return updateUnitFields(id,summaryPatch.parse(input));
  if(op==="HANDOFF")return updateUnitFields(id,deliveryPatch.parse(input));
  const data = actionSchema.parse(input);
  return productionMutation(data.action === "START" ? "production.manage" : "production.control", async (tx, actorId) => {
    const unit = await tx.productionUnit.findUnique({ where: { id } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    if (unit.revision !== data.expectedRevision) throw new AppError("دستگاه تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    const affectedOrders = [unit.orderId, unit.currentOrderId];
    if(data.action==="SET_STATUS"){
      const status=data.targetStatus;
      if(!status || status===unit.status)throw new AppError("وضعیت جدید را انتخاب کنید.");
      if(unit.status==="DELIVERED" && unit.unitType==="DPE"){
        for(const child of await tx.productionUnit.findMany({where:{parentId:id,status:"DELIVERED"}})){
          await stateChange(tx,actorId,child,"RETURN",data.reason);
          affectedOrders.push(child.orderId,child.currentOrderId);
        }
      }
      await tx.productionUnit.update({where:{id},data:{status,revision:{increment:1},
        pausedFromStatus:status==="PAUSED"?(["WAITING","IN_PRODUCTION","RETURNED"].includes(unit.status)?unit.status:"IN_PRODUCTION"):null,
        ...(status==="IN_PRODUCTION" && !unit.productionStartedAt?{productionStartedAt:new Date()}:{}),
        ...(status==="RETURNED" || unit.status==="DELIVERED"?{returnedAt:new Date()}:{})}});
      await recordEvent(tx,actorId,unit,unit.orderId,data.action,data.reason,{status:unit.status},{status});
    } else if (data.action === "TRANSFER" || data.action === "ALLOCATE") {
      const destination = data.action === "TRANSFER" && data.targetOrderId ? await tx.productionOrder.findUnique({where:{id:data.targetOrderId},include:{customer:true,purpose:true}}) : null;
      if (data.action === "TRANSFER" && (!destination || !data.customerId || destination.customerId !== data.customerId || !destination.customer?.active || !destination.purpose.active || await tx.productionEvent.count({ where: { ...orderCancellation, orderId: destination.id } }))) throw new AppError("سفارش معتبر مشتری انتخاب‌شده را مشخص کنید.");
      const purpose = destination?.purpose ?? (data.purposeId ? await tx.productionPurpose.findUnique({where:{id:data.purposeId}}) : null);
      if (!purpose?.active || (!destination && !canAllocateWithoutOrder(purpose))) throw new AppError("هدف تخصیص معتبر را انتخاب کنید.");
      const allocation = {currentOrderId:destination?.id ?? null,customerId:destination?.customerId ?? null,purposeId:purpose.id};
      if (destination && destination.id === unit.currentOrderId) throw new AppError("سفارش مقصد با سفارش فعلی یکسان است.");
      if (unit.unitType === "DAE" && !unit.parentId && (allocation.customerId || purpose.code !== "PREPRODUCTION")) throw new AppError("ابتدا DAE را به دستگاه DPE مناسب متصل کنید.");
      if (unit.parentId) { const parent = await tx.productionUnit.findUnique({where:{id:unit.parentId}}); if (!parent || parent.currentOrderId !== allocation.currentOrderId || parent.customerId !== allocation.customerId || parent.purposeId !== allocation.purposeId) throw new AppError("تخصیص یا انتقال DAE متصل را از دستگاه DPE انجام دهید."); }
      const targets = [unit,...await tx.productionUnit.findMany({where:{parentId:unit.id}})];
      for(const target of targets)if(target.status==="DELIVERED") await stateChange(tx,actorId,target,"RETURN",data.reason);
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
async function cancelOrder(
  tx: Tx, actorId: string, id: string, sourceCustomerId: string | null, units: ProductionUnit[], reason: string,
  allocations: z.output<typeof cancellationAllocationsSchema>,
) {
  const destinations = new Map(allocations.map(destination => [destination.unitId, destination]));
  if (allocations.length !== units.length || destinations.size !== units.length || units.some(unit => !destinations.has(unit.id))) {
    throw new AppError("برای تک‌تک دستگاه‌های سفارش یک مقصد معتبر مشخص کنید.");
  }

  const purposeIds = allocations.flatMap(destination => "purposeId" in destination ? [destination.purposeId] : []);
  const targetOrderIds = allocations.flatMap(destination => "targetOrderId" in destination ? [destination.targetOrderId] : []);
  const [purposes, targetOrders] = await Promise.all([
    tx.productionPurpose.findMany({ where: { id: { in: purposeIds } } }),
    tx.productionOrder.findMany({
      where: { id: { in: targetOrderIds, not: id }, events: { none: orderCancellation }, customer: { active: true }, purpose: { active: true } },
      select: { id: true, customerId: true, purpose: { select: { id: true, code: true } } },
    }),
  ]);
  const targetById = new Map(targetOrders.map(order => [order.id, order]));
  const resolved = new Map<string, { currentOrderId: string | null; customerId: string | null; purposeId: string; purposeCode: string }>();
  for (const unit of units) {
    const destination = destinations.get(unit.id)!;
    if ("targetOrderId" in destination) {
      const target = targetById.get(destination.targetOrderId);
      if (!target || target.customerId !== destination.customerId || target.customerId === sourceCustomerId) {
        throw new AppError(`سفارش معتبر مشتری مقصد را برای دستگاه ${unit.identifier} مشخص کنید.`);
      }
      resolved.set(unit.id, { currentOrderId: target.id, customerId: target.customerId, purposeId: target.purpose.id, purposeCode: target.purpose.code });
    } else {
      const purpose = purposes.find(candidate => candidate.id === destination.purposeId && canAllocateWithoutOrder(candidate));
      if (!purpose) throw new AppError(`هدف تخصیص دستگاه ${unit.identifier} معتبر یا فعال نیست.`);
      resolved.set(unit.id, { currentOrderId: null, customerId: null, purposeId: purpose.id, purposeCode: purpose.code });
    }
  }
  const unitIds = units.map(unit => unit.id);
  const parentIds = units.flatMap(unit => unit.parentId ? [unit.parentId] : []);
  const related = await tx.productionUnit.findMany({ where: { OR: [{ id: { in: parentIds } }, { parentId: { in: unitIds } }] } });
  const relatedById = new Map(related.map(unit => [unit.id, unit]));

  for (const unit of units) {
    const destination = resolved.get(unit.id)!;
    if (unit.status === "DELIVERED") throw new AppError(`ابتدا برگشت دستگاه ${unit.identifier} از مشتری را ثبت کنید.`);
    if (unit.unitType === "DAE" && !unit.parentId && (destination.currentOrderId || destination.purposeCode !== "PREPRODUCTION")) {
      throw new AppError(`دستگاه ${unit.identifier} بدون والد فقط می‌تواند به پیش‌تولید تخصیص یابد.`);
    }
    const parent = unit.parentId ? relatedById.get(unit.parentId) : undefined;
    const neighbours = related.filter(candidate => candidate.parentId === unit.id);
    if (parent) neighbours.push(parent);
    for (const neighbour of neighbours) {
      const proposed = resolved.get(neighbour.id) ?? neighbour;
      const compatible = proposed.currentOrderId === destination.currentOrderId &&
        proposed.customerId === destination.customerId && proposed.purposeId === destination.purposeId;
      if (!compatible) throw new AppError(`مقصد دستگاه‌های متصل ${unit.identifier} و ${neighbour.identifier} باید یکسان باشد. دستگاه خارج از سفارش را ابتدا در شناسنامه آن تعیین تکلیف کنید.`);
    }
  }

  // Persist the disposition of every device before recording the order cancellation.
  for (const unit of units) {
    const before = { currentOrderId: unit.currentOrderId, customerId: unit.customerId, purposeId: unit.purposeId };
    const { currentOrderId, customerId, purposeId } = resolved.get(unit.id)!;
    const allocation = { currentOrderId, customerId, purposeId };
    const after = { ...allocation, identifier: unit.identifier };
    const action = currentOrderId ? "TRANSFER" : "ALLOCATE";
    await tx.productionUnit.update({
      where: { id: unit.id },
      data: { ...allocation, customerAssignedAt: customerId ? new Date() : null, revision: { increment: 1 } },
    });
    await recordEvent(tx, actorId, unit, id, action, reason, before, after);
    for (const relatedOrderId of new Set([unit.orderId, currentOrderId])) {
      if (relatedOrderId && relatedOrderId !== id) await recordEvent(tx, actorId, null, relatedOrderId, action, reason, before, after);
    }
  }
  await recordEvent(tx, actorId, null, id, "ORDER_CANCEL", reason, undefined, { units: units.map(unit => unit.identifier) });
  await bumpOrders(tx, [id, ...units.map(unit => unit.orderId), ...targetOrderIds]);
  return { id, affected: units.length };
}

export async function orderAction(id: string, input: unknown) {
  z.string().uuid().parse(id);
  const data = actionSchema.and(z.object({ allocations: cancellationAllocationsSchema.optional() })).parse(input);
  if (!["PAUSE", "RESUME", "CANCEL"].includes(data.action)) throw new AppError("عملیات سفارش معتبر نیست.");
  return productionMutation("production.control", async (tx, actorId) => {
    const order = await tx.productionOrder.findUnique({ where: { id }, include: { allocatedUnits: {where:{deletedAt:null}}, events: cancellationMarker } });
    if (!order) throw new AppError("سفارش پیدا نشد.", 404);
    if (order.revision !== data.expectedRevision) throw new AppError("سفارش تغییر کرده است؛ اطلاعات را تازه کنید.", 409);
    if (order.events.length) throw new AppError("این سفارش قبلاً لغو شده است.", 409);
    if (data.action === "CANCEL") return cancelOrder(tx, actorId, id, order.customerId, order.allocatedUnits, data.reason, data.allocations ?? []);

    const targets = order.allocatedUnits.filter(unit => data.action === "RESUME"
      ? unit.status === "PAUSED"
      : ["WAITING", "IN_PRODUCTION", "RETURNED"].includes(unit.status));
    if (!targets.length) throw new AppError("دستگاهی برای این عملیات وجود ندارد.");
    for (const unit of targets) await stateChange(tx, actorId, unit, data.action, data.reason);
    await recordEvent(tx, actorId, null, id, `ORDER_${data.action}`, data.reason, undefined, { units: targets.map(unit => unit.identifier) });
    await bumpOrders(tx, [id, ...targets.map(unit => unit.orderId)]);
    return { id, affected: targets.length };
  });
}
export async function savePurpose(input: unknown, id?: string) {
  const payload = !id && typeof input === "object" && input !== null && "code" in input && input.code === ""
    ? { ...input, code: "CUSTOM_" + crypto.randomUUID().replaceAll("-", "") } : input;
  const data = purposeSchema.parse(payload); data.requiresCustomer = purposeNeedsCustomer(data); if (id) z.string().uuid().parse(id);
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
    await tx.unitIdentifierCounter.upsert({ where: { year: current.year }, create: { year: current.year, lastValue: Math.max(current.high,data.nextValue - 1) }, update: { lastValue: Math.max(current.high,data.nextValue - 1) } });
    await tx.auditEvent.create({ data: { actorId, action: "IDENTIFIER_COUNTER_ADVANCED", entity: "UnitIdentifierCounter", entityId: String(current.year), before: { lastValue: current.last }, after: { nextValue: data.nextValue, reason: data.reason } } }); return { nextValue: data.nextValue };
  });
}
