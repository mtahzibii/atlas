import { configuredProductFilter } from "@/modules/catalog/retirement";
import { accountAccess } from "@/modules/auth/access";
import { assertChecklistComplete, beginChecklist, sealChecklist } from "@/modules/checklists/core";
import { assertDocumentEvidence, beginDocuments, evidenceCount, sealDocuments } from "@/modules/documents/core";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { Prisma, type ProductionUnit, type WorkflowStep } from "@/generated/prisma/client";
import { requireActor } from "@/modules/auth/service";
import { orderSchema } from "../production/policy";
import { productionMutation, recordEvent } from "@/modules/production/service";
import { createWorkflow } from "./provision";
import { selectedReviewer, canSignAsManager, actionSchema, assertMutableUnit, assertReview, assertTransition, canRole, completed, canFinishRun, requiresApproval, canReviewStep, defaultSteps, definitionsSchema, dependenciesReady, templateSchema, type StepDefinition } from "./policy";
import {partsRun,partsAccess} from "@/modules/assembly/review-policy";
import type { PlanRow } from "@/modules/assembly/policy";
type Tx = Prisma.TransactionClient;
const person = { id: true, displayName: true };
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
function check(fn: () => void) { try { fn(); } catch (e) { throw new AppError((e as Error).message); } }
export async function workflowActor(tx: Tx, actorId: string) {
  const user = await tx.user.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
  if (!user?.active) throw new AppError("حساب کاربری فعال نیست.", 403);
  const access = accountAccess(user);
  return { id: actorId, roles: access.roleCodes, permissions: access.permissions };
}
export async function currentRun(tx: Tx, unitId: string) { return tx.workflowRun.findFirst({ where: { unitId }, orderBy: { cycle: "desc" }, include: { steps: { orderBy: { position: "asc" } }, template: true } }); }
export async function stepRecord(tx: Tx, id: string, revision: number, unitRevision: number, allowWarehouseReset=false, historicalUpload=false) {
  z.string().uuid().parse(id); const step = await tx.workflowStep.findUnique({ where: { id }, include: { run: { include: { unit: true } } } });
  if (!step || step.run.unit.deletedAt) throw new AppError("مرحله پیدا نشد.", 404);
  const unit = step.run.unit, run = await currentRun(tx, unit.id);
  if (run?.id !== step.runId) throw new AppError("این گردش بایگانی شده است؛ گردش جاری دستگاه را باز کنید.", 409);
  if (step.revision !== revision || unit.revision !== unitRevision) throw new AppError("اطلاعات تغییر کرده است؛ صفحه را تازه کنید.", 409);
  if(step.completionMode==="HISTORICAL") {
    if(!historicalUpload || step.status!=="APPROVED" || run.cycle!==1 || !(unit.productSnapshot as {legacy?:boolean}).legacy)
      throw new AppError("فقط افزودن مدرک به سوابق تولید مجاز است.",403);
    return {step,unit,run,definition:step.definition as unknown as StepDefinition};
  }
  if(historicalUpload && step.key==="ORDER" && ["APPROVED","NOT_STARTED"].includes(step.status) && ["WAREHOUSE","DELIVERED"].includes(unit.status)) return {step,unit,run,definition:step.definition as unknown as StepDefinition};
  if(!(allowWarehouseReset&&unit.status==="WAREHOUSE"))check(() => assertMutableUnit(unit.status)); return { step, unit, run, definition: step.definition as unknown as StepDefinition };
}
export async function orderUploadStep(tx: Tx, actorId:string, id:string, revision:number, unitRevision:number) {
  const data=await stepRecord(tx,id,revision,unitRevision,false,true);
  const {step,definition}=data;
  const actor=await workflowActor(tx,actorId);
  if(step.key!=="ORDER" || definition.fileEnabled===false || !actor.permissions.includes("workflow.execute") ||
    !canRole(actor.roles,definition.executorRoles) ||
    (step.completionMode!=="HISTORICAL" && !(["APPROVED","NOT_STARTED"].includes(step.status) && ["WAREHOUSE","DELIVERED"].includes(data.unit.status)) && (step.status!=="IN_PROGRESS" || step.performedById!==actorId)))
    throw new AppError("مجوز بارگذاری فرم سفارش ندارید.",403);
  return data;
}
export async function workflowEvent(tx: Tx, actorId: string, step: WorkflowStep, unit: ProductionUnit, action: string, reason: string, after: unknown) {
  await tx.workflowEvent.create({ data: { stepId: step.id, action, reason, before: json(step), after: json(after), createdById: actorId } });
  await recordEvent(tx, actorId, unit, unit.orderId, `WORKFLOW_${action}`, reason, { stepId: step.id, key: step.key, status: step.status, attempt: step.attempt }, after);
}
export async function bumpWorkflow(tx: Tx, unit: ProductionUnit) {
  await tx.productionUnit.update({ where: { id: unit.id }, data: { revision: { increment: 1 } } });
  await tx.productionOrder.update({ where: { id: unit.orderId }, data: { revision: { increment: 1 } } });
  if (unit.currentOrderId && unit.currentOrderId !== unit.orderId) await tx.productionOrder.update({where:{id:unit.currentOrderId},data:{revision:{increment:1}}});
}
async function partsReady(tx: Tx, unit: ProductionUnit) {
  const bom = await tx.bomVersion.findUniqueOrThrow({ where: { id: unit.bomVersionId } });
  const change = await tx.unitPartsChange.findFirst({ where: { unitId: unit.id, status: "APPROVED" }, orderBy: { approvedVersion: "desc" } });
  const rows = change ? (change.approvedRows ?? change.rows) as unknown as PlanRow[] : (((unit.productSnapshot as Prisma.JsonObject).orderParts ?? bom.rows) as unknown as PlanRow[]).map((r, i) => ({ ...r, key: `bom-${i}` }));
  const components = await tx.unitComponent.findMany({ where: { unitId: unit.id, removedAt: null } });
  if (rows.some(row => !/^caddy$/i.test(row.categoryName.trim()) && !row.optional && components.filter(c => c.rowKey === row.key).length < row.quantity)) throw new AppError("ثبت قطعات الزامی LOM دستگاه کامل نشده است.");
  if (await tx.unitPartsChange.count({ where: { unitId: unit.id, status: "PENDING", baseVersion:change?.approvedVersion??0 } })) throw new AppError("درخواست تغییر LOM در انتظار تصمیم مدیر است.");
}
async function evidence(tx: Tx, unit: ProductionUnit) {
  const components = await tx.unitComponent.findMany({ where: { unitId: unit.id, removedAt: null }, select: { id: true }, orderBy: { id: "asc" } });
  const plan = await tx.unitPartsChange.findFirst({ where: { unitId: unit.id, status: "APPROVED" }, orderBy: { approvedVersion: "desc" }, select: { id: true } });
  const forms = await tx.productionOrderFile.findMany({ where: { orderId: unit.currentOrderId ?? unit.orderId }, select: { id: true }, orderBy: { id: "asc" } });
  return createHash("sha256").update(JSON.stringify({ components, plan, forms, ipmi: unit.ipmiIp, internal: unit.internalIp })).digest("hex");
}
async function requirements(tx: Tx, step: WorkflowStep, unit: ProductionUnit, def: StepDefinition, values: { notes: string; atpExecutor: string; atpConfirmed: boolean }) {
  const hasChecklist = await assertChecklistComplete(tx, step, unit.id);
  const files = await evidenceCount(tx, step);
  if (def.fileRequired && step.key !== "ORDER" && !files && (def.fileEnabled || !hasChecklist)) throw new AppError("حداقل یک سند برای تلاش جاری این مرحله بارگذاری کنید.");
  if (def.notesRequired && values.notes.length < 3) throw new AppError("توضیحات این مرحله الزامی است.");
  if (step.key === "ATP" && def.fileRequired && (!values.atpExecutor || !values.atpConfirmed || !files)) throw new AppError("نام اجراکننده ATP، فایل خروجی و تأیید بررسی فایل ATP الزامی است.");
  if (step.key === "PARTS") await partsReady(tx, unit);
}
export async function setOrderNumber(tx:Tx, actorId:string, step:WorkflowStep, unit:ProductionUnit, raw:unknown, revision:number){
  const number=orderSchema.shape.productionNumber.parse(raw);
  if(!number)throw new AppError("شماره سفارش تولید را وارد کنید.");
  const id=unit.currentOrderId ?? unit.orderId;
  const order=await tx.productionOrder.findFirst({where:{id,deletedAt:null}});
  if(!order || order.revision!==revision)throw new AppError("سفارش تغییر کرده است. صفحه را تازه کنید.",409);
  if(order.productionNumber===number)return;
  if(await tx.productionOrder.count({where:{productionNumber:number,deletedAt:null}}))
    throw new AppError("شماره سفارش تولید قبلاً ثبت شده است. برای اتصال به سفارش موجود از عملیات دستگاه استفاده کنید.",409);
  await tx.productionOrder.update({where:{id,revision},data:{productionNumber:number,revision:{increment:1}}});
  const reason="تغییر شماره سفارش تولید از "+(order.productionNumber || "—")+" به "+number;
  await workflowEvent(tx,actorId,step,unit,"ORDER_NUMBER",reason,{orderId:id,previous:order.productionNumber,number});
  if(id!==unit.orderId)await recordEvent(tx,actorId,null,id,"ORDER_NUMBER",reason,{number:order.productionNumber},{number});
}
export async function act(id: string, input: unknown) {
  if((input as {action?:string})?.action==="ORDER_NUMBER"){
    const patch=z.object({expectedRevision:z.number().int(),expectedUnitRevision:z.number().int(),orderRevision:z.number().int(),number:z.string()}).parse(input);
    return productionMutation("workflow.execute",async(tx,actorId)=>{
      const {step,unit}=await orderUploadStep(tx,actorId,id,patch.expectedRevision,patch.expectedUnitRevision);
      await setOrderNumber(tx,actorId,step,unit,patch.number,patch.orderRevision);
      await tx.productionUnit.update({where:{id:unit.id},data:{revision:{increment:1}}});
      return {id};
    });
  }
  const data = actionSchema.parse(input), permission = ["APPROVE", "REJECT"].includes(data.action) ? "workflow.approve" : ["SKIP", "RESET"].includes(data.action) ? "workflow.control" : "workflow.execute";
  return productionMutation(permission, (tx, actorId) => actInTransaction(tx, actorId, id, data));
}
export async function approveSelected(input:unknown) {
  const items=z.array(z.object({comment:z.string().trim().min(3).max(3000).optional(),id:z.string().uuid(),unitId:z.string().uuid(),revision:z.number().int().nonnegative(),stepRevision:z.number().int().nonnegative()})).min(1).max(100).parse(input);
  return productionMutation("workflow.approve",async(tx,actorId)=>{
    const revisions=new Map<string,number>();
    for(const item of items){
      const step=await tx.workflowStep.findUniqueOrThrow({where:{id:item.id},select:{run:{select:{unitId:true}}}});
      if(step.run.unitId!==item.unitId)throw new AppError("دستگاه با مرحله مطابقت ندارد.",409);
      const revision=revisions.get(item.unitId)??item.revision;
      await actInTransaction(tx,actorId,item.id,actionSchema.parse({action:"APPROVE",expectedRevision:item.stepRevision,expectedUnitRevision:revision,reason:item.comment??"تأیید مرحله"}));
      revisions.set(item.unitId,revision+1);
    }
    return {count:items.length};
  });
}
export async function actInTransaction(tx: Tx, actorId: string, id: string, data: z.output<typeof actionSchema>, requestId?:string) {
    const actor = await workflowActor(tx, actorId), { step, unit, run, definition: def } = await stepRecord(tx, id, data.expectedRevision, data.expectedUnitRevision,data.action==="RESET" || data.action==="REVISE");
    const revising=data.action==="REVISE";
    if (step.key==="PARTS" || def.dependencies.includes("PARTS")) {
      const latest=await tx.unitPartsChange.findFirst({where:{unitId:unit.id,status:"APPROVED"},orderBy:{approvedVersion:"desc"},select:{approvedVersion:true}});
      if (await tx.unitPartsChange.count({where:{unitId:unit.id,status:"PENDING",baseVersion:latest?.approvedVersion??0}}))
      {
        if(step.key==="PARTS")throw new AppError("تغییر قطعات در انتظار تأیید است.",409);
        const prerequisite=run.steps.find(s=>s.key==="PARTS");
        if(prerequisite)prerequisite.status="PENDING_APPROVAL";
      }
    }
    if (data.managerApproval) {
      if (data.action !== "SUBMIT" || !selectedReviewer(actorId,actor.roles,def) || !canSignAsManager(actor.roles,actor.permissions.includes("workflow.approve"),def))
        throw new AppError("مجوز تأیید به عنوان مدیر تولید را ندارید.",403);
      data = {...data,reason:"تأیید به عنوان مدیر تولید"};
    }
    const reviewNeeded=requiresApproval(def,step.position) && !data.managerApproval;
    if (!reviewNeeded && data.action==="SUBMIT") data={...data,action:"COMPLETE"};
    if(data.action==="COMPLETE" && (reviewNeeded || step.status!=="IN_PROGRESS"))
      throw new AppError("مرحله باید برای تأیید مستقل ارسال شود.");
    check(() => assertTransition(step.status, data.action));
    if(data.action==="RESET" && completed(step.status)) {
      const affected=new Set([step.key]);for(const child of run.steps){if(child.id!==step.id&&(child.definition as unknown as StepDefinition).dependencies.some(key=>affected.has(key))){affected.add(child.key);if(!["NOT_STARTED","FAILED","SKIPPED"].includes(child.status)){const revised=await tx.workflowStep.update({where:{id:child.id},data:{status:"FAILED",completionMode:"REVIEW",endedAt:new Date(),revision:{increment:1}}});await workflowEvent(tx,actorId,child,unit,"RESET","بازبینی پیش‌نیاز: "+data.reason,revised);}}}
      if(unit.status==="WAREHOUSE")await tx.productionUnit.update({where:{id:unit.id},data:{status:"IN_PRODUCTION"}});
    }
    const review = ["APPROVE", "REJECT"].includes(data.action);
    if (review) { if (!selectedReviewer(actorId,actor.roles,def) || !canRole(actor.roles, def.approverRoles)) throw new AppError("نقش شما اجازه تأیید این مرحله را ندارد.", 403); check(() => assertReview(step.performedById, actorId)); }
    else if (!["SKIP", "RESET"].includes(data.action)) {
      if (!canRole(actor.roles, def.executorRoles)) throw new AppError("نقش شما اجازه اجرای این مرحله را ندارد.", 403);
      if (!revising && data.action !== "START" && step.performedById !== actorId) throw new AppError("فقط انجام‌دهنده تلاش جاری می‌تواند آن را ویرایش کند.", 403);
    }
    if (data.action === "SKIP" && def.required) throw new AppError("مرحله الزامی قابل رد کردن نیست.");
    if (["REVISE", "START", "SUBMIT", "APPROVE", "COMPLETE"].includes(data.action) && !dependenciesReady(def, run.steps)) throw new AppError("پیش‌نیازهای این مرحله هنوز تأیید نشده‌اند.");
    if (data.action === "START" && unit.status === "WAITING" && (!["ORDER","PARTS"].includes(step.key) || run.steps.every(s => ["ORDER","PARTS"].includes(s.key)))) {
      await tx.productionUnit.update({ where: { id: unit.id }, data: { status: "IN_PRODUCTION", ...(unit.productionStartedAt ? {} : { productionStartedAt: new Date() }) } });
    }

    if(revising && unit.status==="WAREHOUSE") await tx.productionUnit.update({where:{id:unit.id},data:{status:"IN_PRODUCTION"}});
    const finishRun = async () => {
      if (!canFinishRun(run.steps.map(s => ({
        required: (s.definition as unknown as StepDefinition).required,
        status: s.id === step.id ? (data.action === "SKIP" ? "SKIPPED" : "APPROVED") : s.status,
      })))) return;
      await partsReady(tx, unit);
      await tx.productionUnit.update({ where: { id: unit.id }, data: { status: "WAREHOUSE" } });
    };
    if (data.action === "COMPLETE") {
      await requirements(tx,step,unit,def,data);
      const submitted=await tx.workflowStep.update({where:{id},data:{revision:{increment:1},status:"PENDING_APPROVAL",submittedAt:new Date(),notes:data.notes,atpExecutor:data.atpExecutor,atpConfirmed:data.atpConfirmed,evidence:await evidence(tx,unit)}});
      await sealDocuments(tx,submitted,actorId);
      await sealChecklist(tx,submitted,unit.id,actorId,false,true);
      await finishRun();
      const done = await tx.workflowStep.update({where:{id},data:{revision:{increment:1},status:"APPROVED",completionMode:"DIRECT",approvedById:null,endedAt:new Date()}});
      await workflowEvent(tx,actorId,step,unit,"COMPLETE",data.reason,{...done,requestId,managerApproval:data.managerApproval}); await bumpWorkflow(tx,unit);return {id,revision:done.revision};
    }
    const now = new Date(); let update: Prisma.WorkflowStepUncheckedUpdateInput = { revision: { increment: 1 } };
    if (revising || data.action === "START") update = { ...update, status: "IN_PROGRESS", completionMode:"REVIEW", attempt: { increment: 1 }, performedById: actorId, approvedById: null, startedAt: now, submittedAt: null, endedAt: null, notes: revising || step.status==="FAILED" ? step.notes : "", atpExecutor: revising || step.status==="FAILED" ? step.atpExecutor : "", atpConfirmed: false, evidence: null };
    if (["SAVE", "SUBMIT"].includes(data.action)) update = { ...update, notes: data.notes, atpExecutor: data.atpExecutor, atpConfirmed: data.atpConfirmed };
    if (data.action === "SUBMIT") { await requirements(tx, step, unit, def, data); update = { ...update, status: "PENDING_APPROVAL", submittedAt: now, evidence: await evidence(tx, unit) }; }
    if (data.action === "APPROVE") {
      await requirements(tx, step, unit, def, step);
      await assertDocumentEvidence(tx, step);
      if (step.evidence !== await evidence(tx, unit)) throw new AppError("قطعات، فرم سفارش یا اطلاعات شبکه پس از ارسال تغییر کرده‌اند؛ مرحله را برای اصلاح برگردانید.", 409);
      await finishRun();
      update = { ...update, status: "APPROVED", approvedById: actorId, endedAt: now };
    }
    if (["REJECT", "FAIL", "RESET"].includes(data.action)) update = { ...update, status: "FAILED", completionMode:"REVIEW", endedAt: now };
    if (data.action === "SKIP") await finishRun();
    if (data.action === "SKIP") update = { ...update, status: "SKIPPED", endedAt: now };
    // The database requires APPROVED → FAILED → IN_PROGRESS. Both writes belong to this transaction.
    if(revising) await tx.workflowStep.update({where:{id},data:{status:"FAILED",completionMode:"REVIEW",revision:{increment:1}}});
    const after = await tx.workflowStep.update({ where: { id }, data: update });
    if (revising || data.action === "START") { await beginChecklist(tx, after, unit.id, actorId,revising || step.status==="FAILED"); await beginDocuments(tx, after, actorId); }
    if (data.action === "SUBMIT") await sealDocuments(tx, after, actorId);
    if (["SUBMIT", "APPROVE"].includes(data.action)) await sealChecklist(tx, after, unit.id, actorId, data.action === "APPROVE");
    await workflowEvent(tx, actorId, step, unit, data.action, data.reason, requestId?{...after,requestId}:after); await bumpWorkflow(tx, unit); return { id, revision: after.revision };
}
export async function unitWorkflow(id: string) {
  const actor = await requireActor(); z.string().uuid().parse(id); const db = getDb();
  return db.$transaction(async tx => {
    const unit = await tx.productionUnit.findUnique({ where: { id }, include: { order: { select: { id: true, number: true, productionNumber:true, revision:true, files: true } } } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    const runs = await tx.workflowRun.findMany({ where: { unitId: id }, orderBy: { cycle: "desc" }, include: { template: true, steps: { orderBy: { position: "asc" }, include: { checklistBinding: { include: { template: { select: { id: true, title: true, version: true, isSample: true } } } }, performedBy: { select: person }, approvedBy: { select: person }, files: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } }, events: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } } } } } });
    const templates = await tx.workflowTemplate.findMany({ where: { scopeKey: { in: ["DEFAULT", `MODEL:${unit.productModelId}`, `FAMILY:${(unit.productSnapshot as { family?: string }).family}`] } }, orderBy: { version: "desc" } });
    const parts=runs[0]?.steps.find(s=>s.key==="PARTS");
    if(parts) {
      const version=await tx.unitPartsChange.findFirst({where:{unitId:id,status:"APPROVED"},orderBy:{approvedVersion:"desc"},select:{approvedVersion:true}});
      if(await tx.unitPartsChange.count({where:{unitId:id,status:"PENDING",baseVersion:version?.approvedVersion??0}})) parts.status="PENDING_APPROVAL";
    }

    if(unit.currentOrderId && unit.currentOrderId!==unit.orderId){
      unit.order=await tx.productionOrder.findUniqueOrThrow({where:{id:unit.currentOrderId},select:{id:true,number:true,productionNumber:true,revision:true,files:true}});
    }
    return { unit, canTransfer:actor.permissions.includes("production.control"), runs, templates, actorId: actor.id, roleCodes: actor.roleCodes, canExecute: actor.permissions.includes("workflow.execute"), canApprove: actor.permissions.includes("workflow.approve"), canControl: actor.permissions.includes("workflow.control") };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
export async function applyTemplate(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = z.object({ expectedUnitRevision: z.number().int().min(0), templateId: z.string().uuid().optional(), reason: z.string().trim().min(3).max(3000) }).parse(input);
  return productionMutation("workflow.control", async (tx, actorId) => {
    const unit = await tx.productionUnit.findUnique({ where: { id } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    if (unit.revision !== data.expectedUnitRevision) throw new AppError("اطلاعات دستگاه تغییر کرده است.", 409); check(() => assertMutableUnit(unit.status));
    const run = await createWorkflow(tx, unit, actorId, data.reason, data.templateId);
    await recordEvent(tx, actorId, unit, unit.orderId, "WORKFLOW_TEMPLATE_APPLIED", data.reason, undefined, { runId: run.id, cycle: run.cycle, templateId: run.templateId }); await bumpWorkflow(tx, unit); return { id: run.id };
  });
}
export async function templateOptions() {
  const actor = await requireActor("workflow.configure"), db = getDb();
  const [templates, roles, products] = await Promise.all([db.workflowTemplate.findMany({ orderBy: [{ scopeKey: "asc" }, { version: "desc" }] }), db.role.findMany({ select: { code: true, name: true }, orderBy: { name: "asc" } }), db.productModel.findMany({ where: { active: true, ...await configuredProductFilter(db) }, select: { id: true, family: true, partNumber: true } })]);
  const checklistTemplates = await db.checklistTemplate.findMany({ select: { code: true, title: true, isSample: true, scopeKey: true }, distinct: ["code", "scopeKey"], orderBy: { version: "desc" } });
  const users=await db.user.findMany({where:{active:true},select:{id:true,displayName:true,username:true,roles:{include:{role:true}}},orderBy:{displayName:"asc"}});
  const reviewers=users.flatMap(user=>{
    const access=accountAccess(user);
    return access.permissions.includes("workflow.approve") ? [{id:user.id,name:user.displayName+" ("+user.username+")",roles:access.roleCodes}] : [];
  });
  return { templates, roles, reviewers, products, checklistTemplates, defaults: defaultSteps, canConfigure: actor.permissions.includes("workflow.configure") };
}
export async function publishTemplate(input: unknown) {
  const data = templateSchema.parse(input);
  return productionMutation("workflow.configure", async (tx, actorId) => {
    if (data.scopeKey.startsWith("MODEL:") && !await tx.productModel.count({ where: { id: data.scopeKey.slice(6), active: true } })) throw new AppError("مدل محصول معتبر نیست.");
    const reviewerIds=[...new Set(data.steps.flatMap(s=>s.approverIds??[]))];
    if(reviewerIds.length){
      const users=await tx.user.findMany({where:{active:true,id:{in:reviewerIds}},include:{roles:{include:{role:true}}}});
      const access=new Map(users.map(user=>[user.id,accountAccess(user)]));
      for(const def of data.steps)for(const id of def.approverIds??[]){
        const user=access.get(id);
        if(!user?.permissions.includes("workflow.approve") || !canRole(user.roleCodes,def.approverRoles))
          throw new AppError("تأییدکنندهٔ انتخاب‌شده برای مرحلهٔ «"+def.title+"» فعال نیست یا مجوز لازم را ندارد.");
      }
    }
    const codes = [...new Set(data.steps.flatMap(s => [...s.executorRoles, ...s.approverRoles]))];
    if (await tx.role.count({ where: { code: { in: codes } } }) !== codes.length) throw new AppError("یکی از نقش‌های قالب معتبر نیست.");
    const checklistCodes = [...new Set(data.steps.flatMap(s => s.checklistCode ? [s.checklistCode] : []))];
    const checklistScopes = ["DEFAULT", data.scopeKey];
    if (data.scopeKey.startsWith("MODEL:")) { const product = await tx.productModel.findUniqueOrThrow({ where: { id: data.scopeKey.slice(6) }, select: { family: true } }); checklistScopes.push(`FAMILY:${product.family}`); }
    const known = await tx.checklistTemplate.findMany({ where: { code: { in: checklistCodes }, scopeKey: { in: checklistScopes } }, select: { code: true }, distinct: ["code"] });
    if (known.length !== checklistCodes.length) throw new AppError("یکی از قالب‌های چک‌لیست در دامنه این گردش موجود نیست.");
    const latest = await tx.workflowTemplate.findFirst({ where: { scopeKey: data.scopeKey }, orderBy: { version: "desc" } });
    if ((latest?.version ?? 0) !== data.expectedLatestVersion) throw new AppError("نسخه قالب تغییر کرده است؛ دوباره دریافت کنید.", 409);
    return tx.workflowTemplate.create({ data: { scopeKey: data.scopeKey, version: data.expectedLatestVersion + 1, steps: data.steps, reason: data.reason, createdById: actorId } });
  });
}
export async function approvalInbox() {
  const actor = await requireActor();
  const db = getDb();
  const items: {unitId:string;id:string;messageId:string;title:string;date:Date;by:string;productionId:number;revision:number;stepRevision?:number;reason:string;stale?:boolean}[] = [];
  const visible = {deletedAt:null, status:{notIn:["CANCELLED","PAUSED"]}};
  const [pending, changes] = await Promise.all([
    actor.permissions.includes("workflow.approve") ? db.workflowStep.findMany({
      where:{status:"PENDING_APPROVAL",run:{unit:visible}},
      select:{id:true,revision:true,definition:true,performedById:true,performedBy:{select:person},submittedAt:true,
        events:{where:{action:"SUBMIT"},orderBy:{createdAt:"desc"},take:1,select:{id:true}},
        run:{select:{id:true,unit:{select:{id:true,revision:true,identifierSequence:true,workflows:{orderBy:{cycle:"desc"},take:1,select:{id:true}}}}}}}
    }) : [],
    (actor.permissions.includes("parts.approve") || actor.permissions.includes("workflow.approve")) ? db.unitPartsChange.findMany({
      where:{status:"PENDING",unit:visible,requestedById:{not:actor.id}},
      select:{id:true,reason:true,baseVersion:true,createdAt:true,unitId:true,requestedBy:{select:person},unit:{select:{id:true,revision:true,identifierSequence:true,workflows:partsRun}}}
    }) : []
  ]);
  for (const step of pending) {
      const def = step.definition as unknown as StepDefinition;
      const unit = step.run.unit;
      if (step.run.id !== unit.workflows[0]?.id || !canReviewStep(actor.id,actor.roleCodes,true,step,def)) continue;
      items.push({unitId:unit.id,id:step.id,messageId:step.events[0]?.id??step.id,title:def.title,by:step.performedBy?.displayName??"",date:step.submittedAt!,
        productionId:unit.identifierSequence,revision:unit.revision,stepRevision:step.revision,reason:""});
  }
  const versions=changes.length ? await db.unitPartsChange.groupBy({
    by:["unitId"],where:{unitId:{in:changes.map(c=>c.unitId)},status:"APPROVED"},_max:{approvedVersion:true}
  }) : [];
  const current=new Map(versions.map(v=>[v.unitId,v._max.approvedVersion??0]));
  for (const change of changes) if(partsAccess(actor,change.unit.workflows[0]?.steps[0]?.definition as unknown as StepDefinition|undefined).review) items.push({unitId:change.unitId,id:change.id,messageId:change.id,title:(change.unit.workflows[0]?.steps[0]?.definition as unknown as StepDefinition)?.title || "ثبت قطعات",date:change.createdAt,
      by:change.requestedBy.displayName,productionId:change.unit.identifierSequence,
      revision:change.unit.revision,stale:change.baseVersion!==(current.get(change.unitId)??0),reason:change.reason.replace(/^[A-Z_]+: /,"")});
  return items.sort((a,b)=>b.date.getTime()-a.date.getTime());
}

export async function dashboard() {
  const actor = await requireActor(), db = getDb();
  const units = await db.productionUnit.findMany({ where: { status: { in: ["WAITING", "IN_PRODUCTION", "RETURNED"] } }, include: { customer: { select: { name: true } }, order: { select: { number: true, priority: true } }, workflows: { orderBy: { cycle: "desc" }, take: 1, include: { steps: { orderBy: { position: "asc" } } } } }, orderBy: { createdAt: "asc" } });
  const tasks = units.flatMap(u => { const steps = u.workflows[0]?.steps ?? []; return steps.flatMap(s => {
    const def = s.definition as unknown as StepDefinition;
    const execute = actor.permissions.includes("workflow.execute") && canRole(actor.roleCodes, def.executorRoles) && dependenciesReady(def, steps) && (["NOT_STARTED", "FAILED"].includes(s.status) || s.status==="IN_PROGRESS" && s.performedById === actor.id);
    const review = s.status==="PENDING_APPROVAL" && canReviewStep(actor.id,actor.roleCodes,actor.permissions.includes("workflow.approve"),s,def);
    return execute || review ? [{ id: s.id, unitId: u.id, identifierSequence:u.identifierSequence, identifier: u.identifier, customer: u.customer?.name ?? "بدون مشتری", order: u.order.number, priority: u.order.priority, title: def.title, status: s.status, action: s.status === "PENDING_APPROVAL" ? "بررسی و تأیید" : s.status === "IN_PROGRESS" ? "ادامه اجرا" : "شروع مرحله", progress: Math.round(steps.filter(s => completed(s.status)).length / steps.length * 100) }] : [];
  }); });
  const [totals, produced, models, customerCount, productionOrderCount, testedPartCount] = await db.$transaction([
    db.$queryRaw<{productModelId:string;status:string;count:number}[]>(Prisma.sql`SELECT "productModelId",status,count(*)::float8 count FROM "ProductionUnit" WHERE "deletedAt" IS NULL GROUP BY "productModelId",status`),
    db.$queryRaw<{productModelId:string;count:number}[]>(Prisma.sql`SELECT u."productModelId",count(*)::float8 count FROM "ProductionUnit" u WHERE u."deletedAt" IS NULL AND (u.status IN ('WAREHOUSE','DELIVERED') OR EXISTS(SELECT 1 FROM "WorkflowRun" r JOIN "WorkflowStep" s ON s."runId"=r.id WHERE r."unitId"=u.id AND r.cycle=(SELECT MAX(w.cycle) FROM "WorkflowRun" w WHERE w."unitId"=u.id) AND s.key='FINAL' AND s.status='APPROVED')) GROUP BY u."productModelId"`),
    db.productModel.findMany({orderBy:[{family:"asc"},{partNumber:"asc"}],select:{id:true,name:true,partNumber:true,family:true}}),db.customer.count(),db.productionOrder.count(),db.testedPart.count()]);
  const statusCounts: Record<string, number> = {};
  for (const { status, count } of totals) {
    statusCounts[status] = (statusCounts[status] ?? 0) + count;
  }
  const modelStats = models.map(m=>({...m,registered:totals.filter(t=>t.productModelId===m.id).reduce((n,t)=>n+t.count,0),produced:produced.find(t=>t.productModelId===m.id)?.count ?? 0,inProgress:totals.filter(t=>t.productModelId===m.id && ["WAITING","IN_PRODUCTION","PAUSED","RETURNED"].includes(t.status)).reduce((n,t)=>n+t.count,0)}));
  const [recentDevices,purposeStats] = await db.$transaction([
    db.$queryRaw<{id:string;identifier:string;identifierSequence:number;family:string;model:string;customer:string|null;completedAt:Date}[]>(Prisma.sql`SELECT u.id,u.identifier,u."identifierSequence",p.family,p."partNumber" model,c.name customer,COALESCE(f.finished,u."deliveredAt",u."updatedAt") "completedAt" FROM "ProductionUnit" u JOIN "ProductModel" p ON p.id=u."productModelId" LEFT JOIN "Customer" c ON c.id=u."customerId" LEFT JOIN LATERAL (SELECT coalesce(max(s."endedAt"),(SELECT (e."after"->>'end')::timestamptz FROM "ProductionEvent" e WHERE e."unitId"=u.id AND e.action='HISTORY_DATES' AND NOT EXISTS (SELECT 1 FROM "WorkflowRun" w WHERE w."unitId"=u.id AND w.cycle>1) ORDER BY e."createdAt" DESC LIMIT 1)) finished FROM "WorkflowRun" r JOIN "WorkflowStep" s ON s."runId"=r.id WHERE r."unitId"=u.id AND r.cycle=(SELECT MAX(w.cycle) FROM "WorkflowRun" w WHERE w."unitId"=u.id) AND s.key='FINAL' AND s.status='APPROVED') f ON true WHERE u."deletedAt" IS NULL AND (f.finished IS NOT NULL OR (u.status IN ('WAREHOUSE','DELIVERED') AND NOT (u."productSnapshot" @> '{"legacy":true}'::jsonb))) ORDER BY "completedAt" DESC,u.id LIMIT 5`),
    db.$queryRaw<{code: string; name: string; count: number}[]>(Prisma.sql`
      SELECT p.code, p.name, count(u.id)::float8 AS count
      FROM "ProductionPurpose" p LEFT JOIN "ProductionUnit" u ON u."purposeId" = p.id AND u."deletedAt" IS NULL
      GROUP BY p.id, p.code, p.name, p.active
      HAVING p.active OR count(u.id) > 0
      ORDER BY count(u.id) DESC, p.name, p.code
    `)
  ]);
  return { purposeStats,recentDevices,totalDevices:totals.reduce((n,t)=>n+t.count,0),producedDevices:produced.reduce((n,t)=>n+t.count,0),customerCount,productionOrderCount,testedPartCount,modelStats,totalTasks: tasks.length, tasks: tasks.slice(0, 100), statusCounts, inProduction: statusCounts.IN_PRODUCTION ?? 0, warehouse: statusCounts.WAREHOUSE ?? 0, pendingApproval: units.reduce((n, u) => n + (u.workflows[0]?.steps.filter(s => s.status === "PENDING_APPROVAL").length ?? 0), 0), canConfigure: actor.permissions.includes("workflow.configure") };
}
