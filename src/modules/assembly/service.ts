import { randomUUID } from "node:crypto";
import { partsAccess, partsRun } from "./review-policy";
import { canRole } from "../workflow/policy";
import { accountAccess } from "@/modules/auth/access";
import {isSanGold,suggestedNode,type PartNode} from "./nodes";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import type { Prisma, ProductionUnit, UnitComponent } from "@/generated/prisma/client";
import { requireActor } from "@/modules/auth/service";
import type { Permission } from "@/modules/auth/policy";
import { productionMutation, recordEvent } from "@/modules/production/service";
import { normalizeSerial, serialSchema } from "@/modules/tested-parts/policy";
import { assertEntry, assertWritable, basePlan, changeSchema, decisionSchema, installSchema, modelAllowed, planSchema, type PlanRow } from "./policy";
import type { BomSnapshotRow } from "@/modules/catalog/schemas";
import { actInTransaction, workflowActor } from "@/modules/workflow/service";
import { actionSchema, canReviewStep, requiresApproval, type StepDefinition } from "@/modules/workflow/policy";

type Tx = Prisma.TransactionClient;
const person = { id: true, displayName: true };
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
async function grant(tx: Tx, actorId: string, permission: Permission) {
  const actor = await tx.user.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
  if (!actor?.active || !accountAccess(actor).permissions.includes(permission)) throw new AppError("دسترسی این عملیات را ندارید.", 403);
}
async function unitRecord(tx: Tx, id: string, expectedRevision?: number) {
  z.string().uuid().parse(id);
  const unit = await tx.productionUnit.findUnique({ where: { id }, include: { bomVersion: true } });
  if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
  if (expectedRevision !== undefined && unit.revision !== expectedRevision) throw new AppError("اطلاعات دستگاه تغییر کرده است؛ دوباره دریافت کنید.", 409);
  return unit;
}
async function partsContext(tx:Tx,unit:ProductionUnit,actorId:string) {
  const actor=await workflowActor(tx,actorId);
  const run=await tx.workflowRun.findFirst({where:{unitId:unit.id},orderBy:{cycle:"desc"},select:partsRun.select});
  const step=run?.steps[0];
  const def=step?.definition as unknown as StepDefinition|undefined;
  const proposal=!!step && step.completionMode!=="HISTORICAL" && !unit.partsLockedAt &&
    !["WAREHOUSE","DELIVERED","CANCELLED","PAUSED"].includes(unit.status);
  const access=partsAccess({id:actorId,roleCodes:actor.roles,permissions:actor.permissions},def);
  const execute=actor.permissions.includes("parts.manage") && actor.permissions.includes("workflow.execute") &&
    !!def && canRole(actor.roles,def.executorRoles) && (step?.status!=="IN_PROGRESS" || step.performedById===actorId);
  return {...access,proposal,step,execute};
}
async function ensureNoPending(tx:Tx,unitId:string,baseVersion:number){
  if(await tx.unitPartsChange.count({where:{unitId,baseVersion,status:"PENDING"}}))
    throw new AppError("تغییر قبلی قطعات هنوز در انتظار بررسی است.",409);
}
async function currentPlan(tx: Tx, unit: { id: string; productSnapshot: Prisma.JsonValue; bomVersion: { rows: Prisma.JsonValue } }) {
  const approved = await tx.unitPartsChange.findFirst({ where: { unitId: unit.id, status: "APPROVED" }, orderBy: { approvedVersion: "desc" } });
  const rows = approved ? (approved.approvedRows ?? approved.rows) as unknown as PlanRow[] : basePlan(((unit.productSnapshot as Prisma.JsonObject).orderParts ?? unit.bomVersion.rows) as unknown as BomSnapshotRow[]);
  const categories = await tx.partCategory.findMany({ where: { id: { in: rows.map(r => r.categoryId) } } });
  return { version: approved?.approvedVersion ?? 0, rows: rows.filter(r=>!/^caddy$/i.test(r.categoryName.trim())).map(r => { const c = categories.find(c => c.id === r.categoryId); return { ...r, serialPolicy: c?.serialPolicy ?? r.serialPolicy, requiresTest: c?.requiresTest ?? r.requiresTest }; }) };
}
async function serialDraft(tx: Tx, unitId:string, actorId:string, version:number) {
  const event = await tx.productionEvent.findFirst({
    where:{unitId,createdById:actorId,action:{in:["PARTS_DRAFT","PARTS_PLAN_REQUESTED","PARTS_PLAN_APPROVED"]}},
    orderBy:{createdAt:"desc"}
  });
  if (event?.action !== "PARTS_DRAFT") return null;
  const draft = event.after as unknown as {version:number;rows:PlanRow[]};
  return draft.version===version ? {id:event.id,reason:event.reason,rows:draft.rows} : null;
}

async function bump(tx: Tx, unit: ProductionUnit) {
  await tx.productionUnit.update({ where: { id: unit.id }, data: { revision: { increment: 1 } } });
  await tx.productionOrder.update({ where: { id: unit.orderId }, data: { revision: { increment: 1 } } });
  if (unit.currentOrderId && unit.currentOrderId !== unit.orderId) await tx.productionOrder.update({where:{id:unit.currentOrderId},data:{revision:{increment:1}}});
}
function writable(unit: ProductionUnit, action: string) {
  try { assertWritable(unit.status, action, !!unit.partsLockedAt); } catch (e) { throw new AppError((e as Error).message); }
}
async function identityEvent(tx: Tx, actorId: string, identityId: string, action: string, reason: string, before: unknown, after: unknown) {
  await tx.partIdentityEvent.create({ data: { identityId, action, reason, createdById: actorId, ...(before === undefined ? {} : { before: json(before) }), after: json(after) } });
}
async function testedEvent(tx: Tx, actorId: string, testedId: string, action: string, reason: string, before: unknown, after: unknown) {
  await tx.testedPartEvent.create({ data: { partId: testedId, action, reason, createdById: actorId, before: json(before), after: json(after) } });
}
export async function unitParts(id: string) {
  const actor = await requireActor(); const db = getDb();
  return db.$transaction(async tx => {
    const unit = await unitRecord(tx, id), plan = await currentPlan(tx, unit);
    // Interactive transactions share a single pg client; await each query before issuing the next.
    const context=await partsContext(tx,unit,actor.id);
    const components = await tx.unitComponent.findMany({ where: { unitId: id }, include: { physicalPart: { include: { testedPart: { select: { id: true, result: true, testedAt: true } } } }, installedBy: { select: person }, removedBy: { select: person }, replacedBy: { select: { id: true } } }, orderBy: { installedAt: "asc" } });
    const changes = await tx.unitPartsChange.findMany({ where: { unitId: id }, include: { requestedBy: { select: person }, decidedBy: { select: person } }, orderBy: { createdAt: "desc" } });
    const models = await tx.partModel.findMany({ where: { active: true }, orderBy: { partNumber: "asc" } });
    const categories = await tx.partCategory.findMany({ where: { active: true }, orderBy: { name: "asc" } });
    const active = components.filter(c => !c.removedAt);
    const missing = plan.rows.filter(r => !r.optional && active.filter(c => c.rowKey === r.key).length < r.quantity).map(r => ({ rowKey: r.key, categoryName: r.categoryName, missing: r.quantity - active.filter(c => c.rowKey === r.key).length }));
    const draft = await serialDraft(tx,id,actor.id,plan.version);
    return { structuralDraft:draft?structureChanged(plan.rows,draft.rows):false, stagePending:context.step?.status==="PENDING_APPROVAL", draft, customized:!!unit.bomVersion.orderReference || plan.version>0, unit: { dual:isSanGold(unit.productSnapshot), id: unit.id, identifier: unit.identifier, status: unit.status, revision: unit.revision, partsLockedAt: unit.partsLockedAt }, plan, components, changes:changes.map(c=>({...c,decisionNote:null})), models, categories, missing, complete: missing.length === 0, proposal:context.proposal, canExecuteParts:context.execute, canManage: context.proposal || actor.permissions.includes("parts.manage"), canApprove:context.review, canDirect:context.direct, canReplace: context.proposal || actor.permissions.includes("parts.replace") };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
export async function inspectSerials(id: string, input: unknown) {
  const actor = await requireActor();
  const data = z.object({ draftId:z.string().uuid().optional(), entries: z.array(z.object({ rowKey: z.string().max(80), partModelId: z.string(), serial: z.string().max(256), ignoreComponentId: z.string().uuid().optional() })).max(500) }).parse(input);
  const db = getDb(), unit = await unitRecord(db, id), plan = await currentPlan(db, unit);
  if(data.draftId){
    const draft=await serialDraft(db,id,actor.id,plan.version);
    if(draft?.id!==data.draftId)throw new AppError("پیش‌نویس تغییر کرده است.",409);
    plan.rows=draft.rows;
  }
  const serials = data.entries.map(e => normalizeSerial(e.serial));
  const [identities, tested, models] = await Promise.all([
    db.partIdentity.findMany({ where: { serial: { in: serials.filter(Boolean) } }, include: { installations: { where: { removedAt: null }, include: { unit: { select: { id: true, identifier: true, identifierSequence: true } } } } } }),
    db.testedPart.findMany({ where: { serial: { in: serials.filter(Boolean) } } }), db.partModel.findMany({ where: { id: { in: data.entries.map(e => e.partModelId).filter(Boolean) } } }),
  ]);
  return { matches: data.entries.map((entry, index) => {
    const serial = serials[index], identity = identities.find(p => p.serial === serial), test = tested.find(p => p.serial === serial), row = plan.rows.find(r => r.key === entry.rowKey), model = models.find(m => m.id === entry.partModelId), active = identity?.installations.find(c => c.id !== entry.ignoreComponentId);
    let level = "NEUTRAL", message = "";
    if (!row || !model || !modelAllowed(row, model)) { level = "ERROR"; message = "مدل با لیست تأییدشده سازگار نیست."; }
    else if (!serial) { message = row.serialPolicy === "REQUIRED" ? "سریال را اسکن کنید." : "سریال اختیاری است."; }
    else if (!serialSchema.safeParse(serial).success) { level = "ERROR"; message = "قالب سریال معتبر نیست."; }
    else if (serials.indexOf(serial) !== index) { level = "ERROR"; message = "سریال در همین ثبت تکراری است."; }
    else if (active) { level = "ERROR"; message = `نصب فعال در ${active.unit.identifier}`; }
    else if (identity && identity.partModelId !== model.id || test && test.partModelId !== model.id) { level = "ERROR"; message = "این سریال متعلق به مدل قطعه دیگری است."; }
    else if (test?.installedUnitId && !identity?.installations.some(c => c.id === entry.ignoreComponentId)) { level = "ERROR"; message = `نصب فعال در ${test.installedUnitLabel ?? test.installedUnitId}`; }
    else if (test && (test.result !== "PASS" || ["DEFECTIVE", "QUARANTINE", "REMOVED"].includes(test.status)) || identity && ["DEFECTIVE", "QUARANTINE", "REMOVED"].includes(identity.status)) { level = "ERROR"; message = "قطعه معیوب، قرنطینه یا در انتظار بررسی خروج است."; }
    else if (test?.result === "PASS") { level = "OK"; message = "سابقه تست تأییدشده دارد."; }
    else if (row.requiresTest) { level = "WARNING"; message = "سابقه تست ثبت نشده است؛ نصب با هشدار ثبت خواهد شد."; }
    return { index, serial, level, message, identityId: identity?.id ?? null, testedPartId: test?.id ?? null, location: active ? { id: active.unit.id, identifier: active.unit.identifier } : null };
  }) };
}
async function addComponent(tx: Tx, actorId: string, unit: ProductionUnit, plan: { rows: PlanRow[] }, entry: z.output<typeof import("./policy").entrySchema>, reason: string, replacesId?: string, requestId?:string) {
  const row = plan.rows.find(r => r.key === entry.rowKey);
  const model = await tx.partModel.findUnique({ where: { id: entry.partModelId }, include: { category: true } });
  if (!row || !model?.active || !model.category.active) throw new AppError("قطعه یا مدل فعال را انتخاب کنید.");
  const node=row.node??suggestedNode(row.quantity,entry.slot);
  if(isSanGold(unit.productSnapshot)&&!replacesId&&entry.node&&entry.node!==node)
    throw new AppError("محل نصب قطعه با نود تعیین‌شده در لیست قطعات مطابقت ندارد.");
  const effective = { ...row, serialPolicy: model.category.serialPolicy, requiresTest: model.category.requiresTest };
  try { assertEntry(effective, entry, model); } catch (e) { throw new AppError((e as Error).message); }
  const occupied = await tx.unitComponent.findFirst({ where: { unitId: unit.id, rowKey: entry.rowKey, slot: entry.slot, removedAt: null } });
  if (occupied) throw new AppError("این جایگاه قبلاً ثبت شده است؛ اطلاعات را تازه کنید.", 409);
  let identity = entry.serial ? await tx.partIdentity.findUnique({ where: { serial: entry.serial } }) : null;
  const test = entry.serial ? await tx.testedPart.findUnique({ where: { serial: entry.serial } }) : null;
  if (identity && identity.partModelId !== model.id || test && test.partModelId !== model.id) throw new AppError("سریال متعلق به مدل قطعه دیگری است.", 409);
  const active = identity ? await tx.unitComponent.findFirst({ where: { physicalPartId: identity.id, removedAt: null }, include: { unit: { select: { identifier: true, identifierSequence: true } } } }) : null;
  if (active || test?.installedUnitId) throw new AppError(`سریال دارای نصب فعال در ${active?.unit.identifier ?? test?.installedUnitLabel ?? "دستگاه دیگر"} است. ابتدا آن را خارج کنید.`, 409);
  if (identity && identity.status !== "FREE" || test && (test.result !== "PASS" || test.status !== "FREE")) throw new AppError("قطعه باید سالم و آزاد باشد؛ وضعیت خروج را ابتدا بررسی کنید.");
  if (entry.serial && !identity) identity = await tx.partIdentity.create({ data: { serial: entry.serial, partModelId: model.id, testedPartId: test?.id } });
  const component = await tx.unitComponent.create({ data: { unitId: unit.id, rowKey: row.key, slot: entry.slot, partModelId: model.id, physicalPartId: identity?.id, snapshot: { ...(isSanGold(unit.productSnapshot)?{node:replacesId ? entry.node??node : node}:{}), categoryName: row.categoryName, categoryId: row.categoryId, partName: model.name, partNumber: model.partNumber, serial: entry.serial, serialPolicy: effective.serialPolicy, requiresTest: effective.requiresTest }, testVerified: test?.result === "PASS", installedById: actorId, replacesId } });
  if (identity) {
    await tx.partIdentity.update({ where: { id: identity.id }, data: { status: "INSTALLED", ...(test ? { testedPartId: test.id } : {}) } });
    await identityEvent(tx, actorId, identity.id, replacesId ? "REPLACEMENT_INSTALLED" : "INSTALLED", reason, undefined, { unitId: unit.id, identifier: unit.identifier, componentId: component.id, rowKey: row.key, slot: entry.slot, testVerified: component.testVerified });
  }
  if (test) {
    await tx.testedPart.update({ where: { id: test.id }, data: { status: "INSTALLED", everInstalled: true, installedUnitId: unit.id, installedUnitLabel: unit.identifier, revision: { increment: 1 } } });
    await testedEvent(tx, actorId, test.id, "INSTALLED", reason, { status: test.status }, { serial: test.serial, status: "INSTALLED", unitId: unit.id, installedUnitLabel: unit.identifier });
  }
  await recordEvent(tx, actorId, unit, unit.orderId, replacesId ? "COMPONENT_REPLACED" : "COMPONENT_INSTALLED", reason, replacesId ? { componentId: replacesId, snapshot:(await tx.unitComponent.findUniqueOrThrow({where:{id:replacesId}})).snapshot } : undefined, { requestId, node:(component.snapshot as {node?:string}).node, componentId: component.id, serial: entry.serial, partName:model.name, partNumber: model.partNumber, rowKey: row.key, slot: entry.slot, testVerified: component.testVerified });
  return component;
}
async function partsAction(tx:Tx, actorId:string, stepId:string, unitId:string, action:string, reason:string, managerApproval=false, requestId?:string) {
  const step = await tx.workflowStep.findUniqueOrThrow({where:{id:stepId}});
  const unit = await tx.productionUnit.findUniqueOrThrow({where:{id:unitId}});
  return actInTransaction(tx,actorId,stepId,actionSchema.parse({
    action,managerApproval,expectedRevision:step.revision,expectedUnitRevision:unit.revision,reason
  }),requestId);
}

export async function install(id: string, input: unknown) {
  const data = installSchema.parse(input);
  const requestId=randomUUID();
  return productionMutation("parts.proposal", async (tx, actorId) => {
    const unit = await unitRecord(tx, id, data.expectedRevision); writable(unit, "INSTALL"); const plan = await currentPlan(tx, unit);
    const context=await partsContext(tx,unit,actorId);
    if(!context.proposal)await grant(tx,actorId,"parts.manage");
    if(context.step?.status==="PENDING_APPROVAL")throw new AppError("مرحله قطعات در انتظار تأیید است.",409);
    await ensureNoPending(tx,id,plan.version);
    const additional=context.step?.status==="APPROVED";
    const submitOnly=context.proposal && (!context.execute || additional) && (!!data.draftId || data.completeStage);
    if(submitOnly && !data.draftId && !data.entries.length)throw new AppError("تغییری برای ارسال وجود ندارد.");
    if(data.managerApproval && !context.direct)throw new AppError("تأیید مستقیم مجاز نیست.",403);
    if (data.draftId || (submitOnly && !data.managerApproval)) {
      const draft = data.draftId ? await serialDraft(tx,id,actorId,plan.version) : {id:undefined,rows:plan.rows,reason:data.reason};
      if (!draft || draft.id !== data.draftId) throw new AppError("پیش‌نویس تغییر کرده است.",409);
      const structural=structureChanged(plan.rows,draft.rows);
      const installed=(await tx.unitComponent.findMany({where:{unitId:id,removedAt:null},include:{partModel:true}}))
        .filter(c=>retained(c,draft.rows));
      for(const entry of data.entries){
        const row=draft.rows.find(r=>r.key===entry.rowKey);
        if(!row || !row.variable && row.partModelId!==entry.partModelId || installed.some(c=>c.rowKey===entry.rowKey && c.slot===entry.slot))
          throw new AppError("جایگاه یا مدل قطعه با پیش‌نویس مطابقت ندارد.");
        try {assertEntry(row,entry,{id:entry.partModelId,categoryId:row.categoryId});}
        catch(error){throw new AppError((error as Error).message);}
      }
      let submittedStepId:string|undefined;
      if(data.completeStage && !submitOnly) {
        const run=await tx.workflowRun.findFirst({where:{unitId:id},orderBy:{cycle:"desc"},include:{steps:true}});
        const stage=run?.steps.find(s=>s.key==="PARTS");
        if(!stage || !["NOT_STARTED","FAILED","IN_PROGRESS"].includes(stage.status)) throw new AppError("مرحله ثبت قطعات تغییر کرده است.",409);
        await grant(tx,actorId,"workflow.execute");
        if(stage.status==="IN_PROGRESS" && stage.performedById!==actorId) throw new AppError("مرحله در اختیار کاربر دیگری است.",403);
        if(stage.status!=="IN_PROGRESS") await partsAction(tx,actorId,stage.id,id,"START",draft.reason);
        submittedStepId=stage.id;
      }
      const proposed = draft.rows.map(row=>({...row, submittedStepId, proposedEntries:data.entries.filter(e=>e.rowKey===row.key)}));
      if(proposed.some(row=>!row.optional && row.quantity>row.proposedEntries.length+installed.filter(c=>c.rowKey===row.key).length))
        throw new AppError("سریال همه قطعات الزامی را وارد کنید.");
      if(data.managerApproval || !structural && (!!data.draftId || !data.completeStage || context.execute || additional)){
        const rows=await snapshotRows(tx,draft.rows,plan.rows,actorId);
        await reconcile(tx,unit,rows,actorId,draft.reason,requestId);
        const change=await tx.unitPartsChange.create({data:{id:requestId,unitId:id,baseVersion:plan.version,rows:json(proposed),
          requestedById:actorId,reason:draft.reason,status:"APPROVED",approvedRows:json(rows),approvedVersion:plan.version+1,
          decidedById:actorId,decidedAt:new Date(),decisionNote:data.managerApproval?"تأیید به عنوان مدیر تولید":"اصلاح مدل قطعه"}});
        for(const entry of data.entries)await addComponent(tx,actorId,unit,{rows},entry,draft.reason,undefined,requestId);
        await recordEvent(tx,actorId,unit,unit.orderId,"PARTS_PLAN_APPROVED",draft.reason,{version:plan.version,rows:plan.rows},{changeId:change.id,rows,managerApproval:!!data.managerApproval});
        await bump(tx,unit);
        if(submittedStepId)await partsAction(tx,actorId,submittedStepId,id,"SUBMIT",draft.reason,!!data.managerApproval,requestId);
        return {pending:false};
      }
      const change=await tx.unitPartsChange.create({data:{id:requestId,unitId:id,baseVersion:plan.version,rows:json(proposed),reason:draft.reason,requestedById:actorId}});
      await recordEvent(tx,actorId,unit,unit.orderId,"PARTS_PLAN_REQUESTED",draft.reason,{version:plan.version,rows:plan.rows},{changeId:change.id,rows:proposed});
      await bump(tx,unit);
      return {pending:true};
    }
    const stage = data.completeStage && !submitOnly ? await tx.workflowStep.findFirst({where:{key:"PARTS",run:{unitId:id}},orderBy:{run:{cycle:"desc"}}}) : null;
    if(data.completeStage && !submitOnly){
      await grant(tx,actorId,"workflow.execute");
      if(!stage || !["NOT_STARTED","FAILED","IN_PROGRESS"].includes(stage.status))throw new AppError("مرحله ثبت قطعات قابل تکمیل نیست.",409);
      for(const entry of data.entries){const row=plan.rows.find(r=>r.key===entry.rowKey);if(row?.partModelId&&!row.variable&&row.partModelId!==entry.partModelId)throw new AppError("مدل قطعه باید مطابق LOM سفارش باشد.");}
    }
    const result = []; for (const entry of data.entries) result.push(await addComponent(tx, actorId, unit, plan, entry, data.reason,undefined,requestId));
    await bump(tx, unit);
    if(stage){
      const perform=(action:string)=>partsAction(tx,actorId,stage.id,id,action,data.reason,action==="SUBMIT" && data.managerApproval,requestId);
      if(["NOT_STARTED","FAILED"].includes(stage.status))await perform("START");
      await perform("SUBMIT");
    }
    return { installed: result.length, warnings: result.filter(c => !c.testVerified && (c.snapshot as { requiresTest?: boolean }).requiresTest).length };
  });
}
export async function closeComponent(tx: Tx, actorId: string, component: UnitComponent, unit: Pick<ProductionUnit,"id"|"identifier"|"orderId">, reason: string, disposition: string, requestId?:string) {
  if (component.removedAt) throw new AppError("این نصب قبلاً بسته شده است.", 409);
  const identity = component.physicalPartId ? await tx.partIdentity.findUnique({ where: { id: component.physicalPartId }, include: { testedPart: true } }) : null;
  if (disposition === "FREE" && identity?.testedPart?.result === "FAIL") throw new AppError("قطعه ردشده را نمی‌توان سالم و آزاد اعلام کرد.");
  await tx.unitComponent.update({ where: { id: component.id }, data: { removedAt: new Date(), removedById: actorId, removalReason: reason, removalDisposition: disposition } });
  if (identity) {
    await tx.partIdentity.update({ where: { id: identity.id }, data: { status: disposition } });
    await identityEvent(tx, actorId, identity.id, "REMOVED", reason, { unitId: unit.id, identifier: unit.identifier, componentId: component.id, status: "INSTALLED" }, { status: disposition });
    if (identity.testedPart) { await tx.testedPart.update({ where: { id: identity.testedPart.id }, data: { status: disposition, installedUnitId: null, installedUnitLabel: null, revision: { increment: 1 } } }); await testedEvent(tx, actorId, identity.testedPart.id, "REMOVED", reason, { status: "INSTALLED", unitId: unit.id }, { serial: identity.serial, status: disposition, unitId: unit.id }); }
  }
  await recordEvent(tx, actorId, unit, unit.orderId, "COMPONENT_REMOVED", reason, { componentId: component.id, snapshot: component.snapshot }, { disposition,requestId });
}
type ComponentEdit=z.output<typeof changeSchema> & {componentId:string};
async function applyComponent(tx:Tx, actorId:string, component:UnitComponent, unit:ProductionUnit, plan:{rows:PlanRow[]}, data:z.output<typeof changeSchema>, reason:string,requestId:string) {
  writable(unit,data.action);
  await closeComponent(tx,actorId,component,unit,reason,data.disposition,requestId);
  if(data.action!=="REMOVE") await addComponent(tx,actorId,unit,plan,{node:(component.snapshot as {node?:PartNode}).node??"unknown",rowKey:component.rowKey,slot:component.slot,partModelId:data.partModelId!,serial:data.serial},reason,component.id,requestId);
}
export async function changeComponent(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = changeSchema.parse(input);
  return productionMutation("parts.proposal", async (tx, actorId) => {
    const component = await tx.unitComponent.findUnique({ where: { id } }); if (!component) throw new AppError("نصب قطعه پیدا نشد.", 404);
    const unit = await unitRecord(tx, component.unitId, data.expectedRevision); writable(unit, data.action);
    const plan = await currentPlan(tx, unit), reason = `${data.reasonCode}: ${data.reason}`;
    if (data.action !== "REMOVE" && !data.partModelId) throw new AppError("مدل قطعه جدید را انتخاب کنید.");
    if (data.action === "CORRECT" && data.partModelId === component.partModelId && data.serial === (component.snapshot as { serial?: string }).serial) throw new AppError("سریال یا مدل تغییری نکرده است.");
    const context=await partsContext(tx,unit,actorId);
    if(!context.proposal)await grant(tx,actorId,data.action==="CORRECT"?"parts.manage":"parts.replace");
    if(component.removedAt)throw new AppError("قطعه قبلاً خارج شده است.",409);
    if(data.managerApproval && !context.direct)throw new AppError("تأیید مستقیم مجاز نیست.",403);
    if(context.step?.status==="PENDING_APPROVAL")throw new AppError("مرحله قطعات در انتظار تأیید است.",409);
    await ensureNoPending(tx,unit.id,plan.version);
    const serialOnly=data.action==="CORRECT" && component.partModelId===data.partModelId;
    if(serialOnly && data.disposition!=="FREE" && data.disposition!=="REMOVED")throw new AppError("وضعیت خروج برای اصلاح سریال معتبر نیست.");
    if((context.proposal || data.action==="REMOVE") && !data.managerApproval && !serialOnly){
      if(!plan.rows.some(r=>r.key===component.rowKey))throw new AppError("ردیف قطعه یافت نشد.",409);
      const rows=plan.rows.map(r=>r.key===component.rowKey?{...r,componentEdit:{...data,componentId:id}}:r);
      const change=await tx.unitPartsChange.create({data:{unitId:unit.id,baseVersion:plan.version,rows:json(rows),reason,requestedById:actorId}});
      await recordEvent(tx,actorId,unit,unit.orderId,"PARTS_PLAN_REQUESTED",reason,{version:plan.version,snapshot:component.snapshot},{changeId:change.id,rows});
      await bump(tx,unit);
      return {id:unit.id,pending:true};
    }
    const requestId=randomUUID();
    await applyComponent(tx,actorId,component,unit,plan,data,reason,requestId);
    if(context.proposal && data.managerApproval)await recordEvent(tx,actorId,unit,unit.orderId,"PARTS_PLAN_APPROVED",reason,{componentId:id},{managerApproval:true,changeId:requestId});
    await bump(tx, unit); return { id: unit.id };
  });
}
async function snapshotRows(tx: Tx, input: z.output<typeof planSchema>["rows"], previous: PlanRow[], approvingActorId?: string) {
  const rows: PlanRow[] = [];
  for (const row of input) {
    if (!row.key.startsWith("extra-") && !previous.some(p => p.key === row.key)) throw new AppError("کلید ردیف جدید معتبر نیست.");
    const category = await tx.partCategory.findUnique({ where: { id: row.categoryId } });
    const { manualPartNumber, ...fields } = row;
    let model = manualPartNumber ? await tx.partModel.findUnique({ where: { partNumber: manualPartNumber } })
      : row.partModelId ? await tx.partModel.findUnique({ where: { id: row.partModelId } }) : null;
    if (!category?.active || !row.variable && !model || model && (!model.active || model.categoryId !== category.id) || !row.optional && row.quantity === 0) throw new AppError("دسته، مدل یا تعداد لیست قطعات معتبر نیست.");
    if (manualPartNumber && !model && approvingActorId) {
      model = await tx.partModel.create({ data: { categoryId: category.id, partNumber: manualPartNumber, name: manualPartNumber, createdById: approvingActorId } });
    }
    const alternatives = await tx.partModel.findMany({ where: { id: { in: [...new Set(row.alternativeIds)] }, categoryId: category.id, active: true }, select: { id: true, partNumber: true, name: true }, orderBy: { partNumber: "asc" } });
    if (alternatives.length !== row.alternativeIds.length || alternatives.some(a => a.id === model?.id)) throw new AppError("جایگزین قطعه معتبر نیست.");
    rows.push({ ...fields, partModelId: manualPartNumber && !approvingActorId ? null : model?.id ?? null,
      ...(manualPartNumber && !approvingActorId ? { manualPartNumber } : {}), categoryName: category.name, serialPolicy: category.serialPolicy, requiresTest: category.requiresTest, partName: model?.name ?? manualPartNumber ?? "", partNumber: model?.partNumber ?? manualPartNumber ?? "", alternatives });
  }
  return rows;
}
function structureChanged(before:PlanRow[],after:PlanRow[]) {
  return before.length!==after.length || before.some(old=>{
    const row=after.find(r=>r.key===old.key);
    return !row || row.quantity!==old.quantity || row.categoryId!==old.categoryId || row.node!==old.node || row.optional!==old.optional;
  });
}
function retained(part:UnitComponent & {partModel:{id:string;categoryId:string}},rows:PlanRow[]){
  const row=rows.find(r=>r.key===part.rowKey);
  return !!row && part.slot<row.quantity && (!row.node || row.node===((part.snapshot as {node?:PartNode}).node??"unknown"))
    && modelAllowed(row,part.partModel) && (!row.partModelId || row.partModelId===part.partModelId || row.variable);
}
async function reconcile(tx:Tx,unit:ProductionUnit,rows:PlanRow[],actorId:string,reason:string,requestId:string){
  const active=await tx.unitComponent.findMany({where:{unitId:unit.id,removedAt:null},include:{partModel:true}});
  for(const part of active)if(!retained(part,rows))await closeComponent(tx,actorId,part,unit,reason,"FREE",requestId);
}
async function compatibleActive(tx: Tx, unitId: string, rows: PlanRow[]) {
  const active = await tx.unitComponent.findMany({ where: { unitId, removedAt: null }, include: { partModel: true } });
  for (const part of active) { const row = rows.find(r => r.key === part.rowKey); if (!row || part.slot >= row.quantity || (row.node && row.node!==((part.snapshot as {node?:PartNode}).node??"unknown")) || !modelAllowed(row, part.partModel)) throw new AppError("ابتدا قطعات ناسازگار با لیست جدید را خارج کنید؛ نصب فعال نباید حذف یا پنهان شود."); }
}
export async function requestPlan(id: string, input: unknown) {
  const data = planSchema.parse(input);
  return productionMutation("parts.proposal", async (tx, actorId) => {
    const unit = await unitRecord(tx, id, data.expectedRevision); writable(unit, "PLAN"); const plan = await currentPlan(tx, unit);
    const context=await partsContext(tx,unit,actorId);
    if(!context.proposal)await grant(tx,actorId,"parts.manage");
    if(data.approve && !context.direct)throw new AppError("تأیید مستقیم فقط برای مدیر تولید مجاز است.",403);
    if(context.step?.status==="PENDING_APPROVAL")throw new AppError("مرحله قطعات در انتظار تأیید است.",409);
    await ensureNoPending(tx,id,plan.version);
    const rows = await snapshotRows(tx, data.rows, plan.rows, data.approve ? actorId : undefined);
    if (data.draft && !data.approve && rows.length) {
      writable(unit,"INSTALL");
      const active = await tx.unitComponent.findMany({where:{unitId:id,removedAt:null}});
      if(rows.some(row=>!row.optional && !row.partModelId && active.filter(c=>c.rowKey===row.key).length<row.quantity))
        throw new AppError("برای ثبت سریال، مدل قطعات الزامی را از کاتالوگ انتخاب کنید.");
      const draft = await recordEvent(tx,actorId,unit,unit.orderId,"PARTS_DRAFT",data.reason,{rows:plan.rows},{version:plan.version,rows});
      await bump(tx,unit);
      return {id:draft.id};
    }
    const requestId=randomUUID();
    if (data.approve) await reconcile(tx,unit,rows,actorId,data.reason,requestId);
    const change = await tx.unitPartsChange.create({ data: { id:requestId,unitId: id, baseVersion: plan.version, rows: json(rows), reason: data.reason, requestedById: actorId, ...(data.approve ? { status: "APPROVED", approvedVersion: plan.version + 1, decidedById: actorId, decidedAt: new Date(), decisionNote: data.reason } : {}) } });
    await recordEvent(tx, actorId, unit, unit.orderId, data.approve ? "PARTS_PLAN_APPROVED" : "PARTS_PLAN_REQUESTED", data.reason, { version: plan.version,rows:plan.rows }, { changeId: change.id, rows }); await bump(tx, unit); return { id: change.id,pending:!data.approve };
  });
}
export async function decidePlan(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = decisionSchema.parse(input);
  return productionMutation("parts.proposal", async (tx, actorId) => {
    const change = await tx.unitPartsChange.findUnique({ where: { id } }); if (!change || change.status !== "PENDING") throw new AppError("درخواست باز پیدا نشد.", 409);
    const unit = await unitRecord(tx, change.unitId, data.expectedRevision); writable(unit, "PLAN"); const plan = await currentPlan(tx, unit);
    const context=await partsContext(tx,unit,actorId);
    if(!context.review || change.requestedById===actorId) throw new AppError("شما مجاز به تصمیم‌گیری برای این درخواست نیستید.",403);
    if (data.decision === "APPROVE" && change.baseVersion !== plan.version) throw new AppError("لیست قطعات از زمان درخواست تغییر کرده است؛ درخواست تازه ثبت کنید.", 409);
    const proposedRows=change.rows as unknown as (PlanRow & {componentEdit?:ComponentEdit})[];
    const edit=proposedRows.find(row=>row.componentEdit)?.componentEdit;
    const rows = data.decision === "APPROVE" ? edit ? plan.rows : await snapshotRows(tx, proposedRows.map(({proposedEntries,submittedStepId,...row}:PlanRow & {proposedEntries?:unknown;submittedStepId?:unknown})=>row), plan.rows, actorId) : undefined;
    if(rows && edit){
      const component=await tx.unitComponent.findUnique({where:{id:edit.componentId}});
      if(!component || component.unitId!==unit.id || component.removedAt) throw new AppError("قطعه از زمان درخواست تغییر کرده است.",409);
      await applyComponent(tx,actorId,component,unit,plan,changeSchema.parse(edit),change.reason,id);
    }
    if(rows && !edit) await reconcile(tx,unit,rows,actorId,change.reason,id);
    if (rows) await compatibleActive(tx, unit.id, rows);
    await tx.unitPartsChange.update({ where: { id }, data: { ...(rows ? { approvedRows: json(rows) } : {}), status: data.decision === "APPROVE" ? "APPROVED" : "REJECTED", approvedVersion: data.decision === "APPROVE" ? plan.version + 1 : null, decidedById: actorId, decidedAt: new Date(), decisionNote: data.note } });
    const linkedStep=(change.rows as unknown as {submittedStepId?:string}[])[0]?.submittedStepId;
    if(data.decision==="REJECT" && context.proposal && linkedStep && context.step?.id===linkedStep &&
       context.step.status==="IN_PROGRESS" && context.step.performedById===change.requestedById){
      const stage=await tx.workflowStep.findUniqueOrThrow({where:{id:linkedStep}});
      if(stage.startedAt && stage.startedAt<=change.createdAt)
        await partsAction(tx,actorId,linkedStep,unit.id,"RESET",data.note,false,id);
    }
    if(rows && !edit){
      const proposed = change.rows as unknown as {submittedStepId?:string;proposedEntries?:z.output<typeof installSchema>["entries"]}[];
      const entries = proposed.flatMap(row=>row.proposedEntries??[]);
      if(entries.length) {
        writable(unit,"INSTALL");
        await workflowActor(tx,change.requestedById);
        for(const entry of entries) await addComponent(tx,change.requestedById,unit,{rows},entry,change.reason,undefined,id);
      }
      const stepId = proposed[0]?.submittedStepId;
      if(stepId){
        const stage=await tx.workflowStep.findUniqueOrThrow({where:{id:stepId},include:{checklistBinding:true}});
        const def=stage.definition as unknown as StepDefinition;
        const reviewer=await workflowActor(tx,actorId);
        if(stage.status==="IN_PROGRESS" && stage.performedById===change.requestedById &&
          !def.fileEnabled && !def.fileRequired && !def.notesRequired && !def.notesEnabled && !stage.checklistBinding) {
          await grant(tx,change.requestedById,"workflow.execute");
          await partsAction(tx,change.requestedById,stage.id,unit.id,"SUBMIT",change.reason,false,id);
          if(requiresApproval(def,stage.position) && canReviewStep(actorId,reviewer.roles,reviewer.permissions.includes("workflow.approve"),stage,def))
            await partsAction(tx,actorId,stage.id,unit.id,"APPROVE",data.note,false,id);
        }
      }
    }
    await recordEvent(tx, actorId, unit, unit.orderId, `PARTS_PLAN_${data.decision}`, data.note, { version: plan.version,rows:plan.rows }, { changeId: id,rows:rows??plan.rows }); await bump(tx, unit); return { id: unit.id };
  });
}
export async function partHistory(serial: string) {
  const actor = await requireActor(); const key = serialSchema.parse(serial);
  const part = await getDb().partIdentity.findUnique({ where: { serial: key }, include: { partModel: { include: { category: true } }, testedPart: { include: { batch: { include: { files: true } }, files: true, events: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } } } }, installations: { include: { unit: { select: { id: true, identifier: true, identifierSequence: true, customer: { select: { name: true } } } }, installedBy: { select: person }, removedBy: { select: person }, replacedBy: { include: { physicalPart: { select: { serial: true } } } } }, orderBy: { installedAt: "asc" } }, events: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } } } });
  if (!part) {
    const testedPart = await getDb().testedPart.findUnique({ where: { serial: key }, include: { partModel: { include: { category: true } }, batch: { include: { files: true } }, files: true, events: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } } } });
    if (!testedPart) throw new AppError("برای این سریال سابقه تست یا نصب ثبت نشده است.", 404);
    return { id: testedPart.id, serial: key, partModelId: testedPart.partModelId, partModel: testedPart.partModel, testedPartId: testedPart.id, testedPart, status: testedPart.status, createdAt: testedPart.createdAt, installations: [], events: [], canDisposition: false };
  }
  return { ...part, canDisposition: actor.permissions.includes("parts.disposition") };
}
export async function setDisposition(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = z.object({ status: z.enum(["FREE", "DEFECTIVE", "QUARANTINE", "REMOVED"]), reason: z.string().trim().min(3).max(3000) }).parse(input);
  return productionMutation("parts.disposition", async (tx, actorId) => {
    const part = await tx.partIdentity.findUnique({ where: { id }, include: { testedPart: true } }); if (!part) throw new AppError("قطعه پیدا نشد.", 404);
    if (await tx.unitComponent.count({ where: { physicalPartId: id, removedAt: null } })) throw new AppError("قطعه هنوز نصب فعال دارد.");
    if (data.status === "FREE" && part.testedPart?.result === "FAIL") throw new AppError("قطعه ردشده نمی‌تواند سالم اعلام شود.");
    await tx.partIdentity.update({ where: { id }, data: { status: data.status } });
    if (part.testedPart) { await tx.testedPart.update({ where: { id: part.testedPart.id }, data: { status: data.status, revision: { increment: 1 } } }); await testedEvent(tx, actorId, part.testedPart.id, "DISPOSITION", data.reason, { status: part.status }, { serial: part.serial, status: data.status }); }
    await identityEvent(tx, actorId, id, "DISPOSITION", data.reason, { status: part.status }, { status: data.status }); return { id };
  });
}
