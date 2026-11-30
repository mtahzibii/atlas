import { assertChecklistComplete, beginChecklist, sealChecklist, completeSubmittedChecklist } from "@/modules/checklists/core";
import { assertDocumentEvidence, beginDocuments, evidenceCount, sealDocuments } from "@/modules/documents/core";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { Prisma, type ProductionUnit, type WorkflowStep } from "@/generated/prisma/client";
import { requireActor } from "@/modules/auth/service";
import { productionMutation, recordEvent } from "@/modules/production/service";
import { createWorkflow } from "./provision";
import { actionSchema, assertMutableUnit, assertReview, assertTransition, canRole, completed, defaultSteps, definitionsSchema, dependenciesReady, templateSchema, type StepDefinition } from "./policy";
import type { PlanRow } from "@/modules/assembly/policy";
type Tx = Prisma.TransactionClient;
const person = { id: true, displayName: true };
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
function check(fn: () => void) { try { fn(); } catch (e) { throw new AppError((e as Error).message); } }
export async function workflowActor(tx: Tx, actorId: string) {
  const user = await tx.user.findUnique({ where: { id: actorId }, include: { roles: { include: { role: true } } } });
  if (!user?.active) throw new AppError("حساب کاربری فعال نیست.", 403);
  return { id: actorId, roles: user.roles.map(r => r.role.code), permissions: [...new Set(user.roles.flatMap(r => r.role.permissions))] };
}
export async function currentRun(tx: Tx, unitId: string) { return tx.workflowRun.findFirst({ where: { unitId }, orderBy: { cycle: "desc" }, include: { steps: { orderBy: { position: "asc" } }, template: true } }); }
export async function stepRecord(tx: Tx, id: string, revision: number, unitRevision: number, allowWarehouseReset=false) {
  z.string().uuid().parse(id); const step = await tx.workflowStep.findUnique({ where: { id }, include: { run: { include: { unit: true } } } });
  if (!step) throw new AppError("مرحله پیدا نشد.", 404);
  const unit = step.run.unit, run = await currentRun(tx, unit.id);
  if (run?.id !== step.runId) throw new AppError("این گردش بایگانی شده است؛ گردش جاری دستگاه را باز کنید.", 409);
  if (step.revision !== revision || unit.revision !== unitRevision) throw new AppError("اطلاعات تغییر کرده است؛ صفحه را تازه کنید.", 409);
  if(!(allowWarehouseReset&&unit.status==="WAREHOUSE"))check(() => assertMutableUnit(unit.status)); return { step, unit, run, definition: step.definition as unknown as StepDefinition };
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
  const rows = change ? change.rows as unknown as PlanRow[] : (bom.rows as unknown as PlanRow[]).map((r, i) => ({ ...r, key: `bom-${i}` }));
  const components = await tx.unitComponent.findMany({ where: { unitId: unit.id, removedAt: null } });
  if (rows.some(row => !/^caddy$/i.test(row.categoryName.trim()) && !row.optional && components.filter(c => c.rowKey === row.key).length < row.quantity)) throw new AppError("ثبت قطعات الزامی LOM دستگاه کامل نشده است.");
  if (await tx.unitPartsChange.count({ where: { unitId: unit.id, status: "PENDING" } })) throw new AppError("درخواست تغییر LOM در انتظار تصمیم مدیر است.");
}
async function evidence(tx: Tx, unit: ProductionUnit) {
  const components = await tx.unitComponent.findMany({ where: { unitId: unit.id, removedAt: null }, select: { id: true }, orderBy: { id: "asc" } });
  const plan = await tx.unitPartsChange.findFirst({ where: { unitId: unit.id, status: "APPROVED" }, orderBy: { approvedVersion: "desc" }, select: { id: true } });
  const forms = await tx.productionOrderFile.findMany({ where: { orderId: unit.orderId }, select: { id: true }, orderBy: { id: "asc" } });
  return createHash("sha256").update(JSON.stringify({ components, plan, forms, ipmi: unit.ipmiIp, internal: unit.internalIp })).digest("hex");
}
async function requirements(tx: Tx, step: WorkflowStep, unit: ProductionUnit, def: StepDefinition, values: { notes: string; atpExecutor: string; atpConfirmed: boolean }) {
  const hasChecklist = await assertChecklistComplete(tx, step, unit.id);
  const files = await evidenceCount(tx, step);
  if (step.key === "ORDER" && !await tx.productionOrderFile.count({ where: { orderId: unit.orderId } })) throw new AppError("فرم سفارش تولید را در صفحه سفارش بارگذاری کنید.");
  if (def.fileRequired && step.key !== "ORDER" && !files && !hasChecklist) throw new AppError("حداقل یک سند برای تلاش جاری این مرحله بارگذاری کنید.");
  if (def.notesRequired && values.notes.length < 3) throw new AppError("توضیحات این مرحله الزامی است.");
  if (step.key === "ATP" && (!values.atpExecutor || !values.atpConfirmed || !files)) throw new AppError("نام اجراکننده ATP، فایل خروجی و تأیید بررسی فایل ATP الزامی است.");
  if (["PARTS", "FINAL"].includes(step.key)) await partsReady(tx, unit);
}
export async function act(id: string, input: unknown) {
  const data = actionSchema.parse(input), permission = ["APPROVE", "REJECT"].includes(data.action) ? "workflow.approve" : ["SKIP", "RESET"].includes(data.action) ? "workflow.control" : "workflow.execute";
  return productionMutation(permission, (tx, actorId) => actInTransaction(tx, actorId, id, data));
}
export async function actInTransaction(tx: Tx, actorId: string, id: string, data: z.output<typeof actionSchema>) {
    const actor = await workflowActor(tx, actorId), { step, unit, run, definition: def } = await stepRecord(tx, id, data.expectedRevision, data.expectedUnitRevision,data.action==="RESET");
    check(() => assertTransition(step.status, data.action));
    if(data.action==="RESET" && completed(step.status)) {
      const affected=new Set([step.key]);for(const child of run.steps){if(child.id!==step.id&&(child.definition as unknown as StepDefinition).dependencies.some(key=>affected.has(key))){affected.add(child.key);if(!["NOT_STARTED","FAILED","SKIPPED"].includes(child.status)){const revised=await tx.workflowStep.update({where:{id:child.id},data:{status:"FAILED",completionMode:"REVIEW",endedAt:new Date(),revision:{increment:1}}});await workflowEvent(tx,actorId,child,unit,"RESET","بازبینی پیش‌نیاز: "+data.reason,revised);}}}
      if(unit.status==="WAREHOUSE")await tx.productionUnit.update({where:{id:unit.id},data:{status:"IN_PRODUCTION"}});
    }
    const review = ["APPROVE", "REJECT"].includes(data.action);
    if (review) { if (!canRole(actor.roles, def.approverRoles)) throw new AppError("نقش شما اجازه تأیید این مرحله را ندارد.", 403); check(() => assertReview(step.performedById, actorId)); }
    else if (!["SKIP", "RESET"].includes(data.action)) {
      if (!canRole(actor.roles, def.executorRoles)) throw new AppError("نقش شما اجازه اجرای این مرحله را ندارد.", 403);
      if (data.action !== "START" && step.performedById !== actorId) throw new AppError("فقط انجام‌دهنده تلاش جاری می‌تواند آن را ویرایش کند.", 403);
    }
    if (data.action === "SKIP" && ["ORDER", "PARTS", "FINAL"].includes(step.key)) throw new AppError("این مرحله اصلی قابل غیرضروری کردن نیست.");
    if (["START", "SUBMIT", "APPROVE", "COMPLETE"].includes(data.action) && !dependenciesReady(def, run.steps)) throw new AppError("پیش‌نیازهای این مرحله هنوز تأیید نشده‌اند.");
    if (step.key === "HW_INSTALL" && data.action === "START") {
      if (!await tx.productionOrderFile.count({ where: { orderId: unit.orderId } })) throw new AppError("پیش از شروع مونتاژ، فرم سفارش را بارگذاری کنید.");
      await tx.productionUnit.update({ where: { id: unit.id }, data: { status: "IN_PRODUCTION", ...(unit.productionStartedAt ? {} : { productionStartedAt: new Date() }) } });
    }
    if (data.action === "COMPLETE") {
      if(step.status === "IN_PROGRESS") {
        await requirements(tx,step,unit,{...def,notesRequired:false},data);
        const submitted = await tx.workflowStep.update({where:{id},data:{revision:{increment:1},status:"PENDING_APPROVAL",submittedAt:new Date(),notes:data.notes,atpExecutor:data.atpExecutor,atpConfirmed:data.atpConfirmed,evidence:await evidence(tx,unit)}});
        await sealDocuments(tx,submitted,actorId); await sealChecklist(tx,submitted,unit.id,actorId,false,true);
      } else {
        await requirements(tx,step,unit,{...def,notesRequired:false},step); await assertDocumentEvidence(tx,step);
        if(step.evidence !== await evidence(tx,unit)) throw new AppError("اطلاعات دستگاه تغییر کرده است؛ مدیر باید مرحله را برای اصلاح بازگرداند.",409);
      }
      if(step.key === "FINAL") {
        if(run.steps.some(s=>s.key!=="FINAL" && ((s.definition as unknown as StepDefinition).required && !completed(s.status) || ["IN_PROGRESS","PENDING_APPROVAL","FAILED"].includes(s.status)))) throw new AppError("مراحل الزامی و کارهای باز را کامل کنید.");
        await tx.productionUnit.update({where:{id:unit.id},data:{status:"WAREHOUSE"}});
      }
      const done = await tx.workflowStep.update({where:{id},data:{revision:{increment:1},status:"APPROVED",completionMode:"DIRECT",approvedById:null,endedAt:new Date()}});
      if(step.status==="PENDING_APPROVAL")await completeSubmittedChecklist(tx,done,actorId);
      await workflowEvent(tx,actorId,step,unit,"COMPLETE",data.reason,done); await bumpWorkflow(tx,unit);return {id,revision:done.revision};
    }
    const now = new Date(); let update: Prisma.WorkflowStepUncheckedUpdateInput = { revision: { increment: 1 } };
    if (data.action === "START") update = { ...update, status: "IN_PROGRESS", attempt: { increment: 1 }, performedById: actorId, approvedById: null, startedAt: now, submittedAt: null, endedAt: null, notes: "", atpExecutor: "", atpConfirmed: false, evidence: null };
    if (["SAVE", "SUBMIT"].includes(data.action)) update = { ...update, notes: data.notes, atpExecutor: data.atpExecutor, atpConfirmed: data.atpConfirmed };
    if (data.action === "SUBMIT") { await requirements(tx, step, unit, def, data); update = { ...update, status: "PENDING_APPROVAL", submittedAt: now, evidence: await evidence(tx, unit) }; }
    if (data.action === "APPROVE") {
      await requirements(tx, step, unit, def, step);
      await assertDocumentEvidence(tx, step);
      if (step.evidence !== await evidence(tx, unit)) throw new AppError("قطعات، فرم سفارش یا اطلاعات شبکه پس از ارسال تغییر کرده‌اند؛ مرحله را برای اصلاح برگردانید.", 409);
      if (step.key === "FINAL") {
        if (run.steps.some(s => s.key !== "FINAL" && ((s.definition as unknown as StepDefinition).required && !completed(s.status) || ["IN_PROGRESS", "PENDING_APPROVAL", "FAILED"].includes(s.status)))) throw new AppError("همه مراحل الزامی باید تأیید و کارهای باز تعیین تکلیف شوند.");
        await tx.productionUnit.update({ where: { id: unit.id }, data: { status: "WAREHOUSE" } });
      }
      update = { ...update, status: "APPROVED", approvedById: actorId, endedAt: now };
    }
    if (["REJECT", "FAIL", "RESET"].includes(data.action)) update = { ...update, status: "FAILED", completionMode:"REVIEW", endedAt: now };
    if (data.action === "SKIP") update = { ...update, status: "SKIPPED", endedAt: now };
    const after = await tx.workflowStep.update({ where: { id }, data: update });
    if (data.action === "START") { await beginChecklist(tx, after, unit.id, actorId); await beginDocuments(tx, after, actorId); }
    if (data.action === "SUBMIT") await sealDocuments(tx, after, actorId);
    if (["SUBMIT", "APPROVE"].includes(data.action)) await sealChecklist(tx, after, unit.id, actorId, data.action === "APPROVE");
    await workflowEvent(tx, actorId, step, unit, data.action, data.reason, after); await bumpWorkflow(tx, unit); return { id, revision: after.revision };
}
export async function unitWorkflow(id: string) {
  const actor = await requireActor(); z.string().uuid().parse(id); const db = getDb();
  return db.$transaction(async tx => {
    const unit = await tx.productionUnit.findUnique({ where: { id }, include: { order: { select: { id: true, number: true, files: true } } } }); if (!unit) throw new AppError("دستگاه پیدا نشد.", 404);
    const runs = await tx.workflowRun.findMany({ where: { unitId: id }, orderBy: { cycle: "desc" }, include: { template: true, steps: { orderBy: { position: "asc" }, include: { checklistBinding: { include: { template: { select: { id: true, title: true, version: true, isSample: true } } } }, performedBy: { select: person }, approvedBy: { select: person }, files: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } }, events: { include: { createdBy: { select: person } }, orderBy: { createdAt: "asc" } } } } } });
    const templates = await tx.workflowTemplate.findMany({ where: { scopeKey: { in: ["DEFAULT", `MODEL:${unit.productModelId}`, `FAMILY:${(unit.productSnapshot as { family?: string }).family}`] } }, orderBy: { version: "desc" } });
    return { unit, runs, templates, actorId: actor.id, roleCodes: actor.roleCodes, canExecute: actor.permissions.includes("workflow.execute"), canApprove: actor.permissions.includes("workflow.approve"), canControl: actor.permissions.includes("workflow.control") };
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
  const [templates, roles, products] = await Promise.all([db.workflowTemplate.findMany({ orderBy: [{ scopeKey: "asc" }, { version: "desc" }] }), db.role.findMany({ select: { code: true, name: true }, orderBy: { name: "asc" } }), db.productModel.findMany({ where: { active: true }, select: { id: true, family: true, partNumber: true } })]);
  const checklistTemplates = await db.checklistTemplate.findMany({ select: { code: true, title: true, isSample: true }, distinct: ["code"], orderBy: { version: "desc" } });
  return { templates, roles, products, checklistTemplates, defaults: defaultSteps, canConfigure: actor.permissions.includes("workflow.configure") };
}
export async function publishTemplate(input: unknown) {
  const data = templateSchema.parse(input);
  return productionMutation("workflow.configure", async (tx, actorId) => {
    if (data.scopeKey.startsWith("MODEL:") && !await tx.productModel.count({ where: { id: data.scopeKey.slice(6), active: true } })) throw new AppError("مدل محصول معتبر نیست.");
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
export async function dashboard() {
  const actor = await requireActor(), db = getDb();
  const units = await db.productionUnit.findMany({ where: { status: { in: ["WAITING", "IN_PRODUCTION", "RETURNED"] } }, include: { customer: { select: { name: true } }, order: { select: { number: true, priority: true } }, workflows: { orderBy: { cycle: "desc" }, take: 1, include: { steps: { orderBy: { position: "asc" } } } } }, orderBy: { createdAt: "asc" } });
  const tasks = units.flatMap(u => { const steps = u.workflows[0]?.steps ?? []; return steps.flatMap(s => {
    const def = s.definition as unknown as StepDefinition;
    const execute = actor.permissions.includes("workflow.execute") && canRole(actor.roleCodes, def.executorRoles) && dependenciesReady(def, steps) && (["NOT_STARTED", "FAILED"].includes(s.status) || ["IN_PROGRESS","PENDING_APPROVAL"].includes(s.status) && s.performedById === actor.id);
    return execute ? [{ id: s.id, unitId: u.id, identifier: u.identifier, customer: u.customer?.name ?? "بدون مشتری", order: u.order.number, priority: u.order.priority, title: s.key==="PARTS"?"دریافت قطعات از انبار و ثبت سریال":def.title, status: s.status, action: s.status === "PENDING_APPROVAL" ? "تکمیل مرحله" : s.status === "IN_PROGRESS" ? "ادامه اجرا" : "شروع مرحله", progress: Math.round(steps.filter(s => completed(s.status)).length / steps.length * 100) }] : [];
  }); });
  const inProduction = await db.productionUnit.count({ where: { status: "IN_PRODUCTION" } }), warehouse = await db.productionUnit.count({ where: { status: "WAREHOUSE" } });
  const [totals, produced, models, customerCount] = await db.$transaction([
    db.$queryRaw<{productModelId:string;status:string;count:number}[]>(Prisma.sql`SELECT "productModelId",status,count(*)::float8 count FROM "ProductionUnit" GROUP BY "productModelId",status`),
    db.$queryRaw<{productModelId:string;count:number}[]>(Prisma.sql`SELECT u."productModelId",count(*)::float8 count FROM "ProductionUnit" u WHERE u.status IN ('WAREHOUSE','DELIVERED') OR EXISTS(SELECT 1 FROM "WorkflowRun" r JOIN "WorkflowStep" s ON s."runId"=r.id WHERE r."unitId"=u.id AND s.key='FINAL' AND s.status='APPROVED') GROUP BY u."productModelId"`),
    db.productModel.findMany({orderBy:[{family:"asc"},{partNumber:"asc"}],select:{id:true,name:true,partNumber:true,family:true}}),db.customer.count()]);
  const modelStats = models.map(m=>({...m,registered:totals.filter(t=>t.productModelId===m.id).reduce((n,t)=>n+t.count,0),produced:produced.find(t=>t.productModelId===m.id)?.count ?? 0,inProgress:totals.filter(t=>t.productModelId===m.id && ["WAITING","IN_PRODUCTION","PAUSED","RETURNED"].includes(t.status)).reduce((n,t)=>n+t.count,0)}));
  const [recentDevices,recentParts] = await db.$transaction([
    db.$queryRaw<{id:string;identifier:string;family:string;model:string;customer:string|null;completedAt:Date}[]>(Prisma.sql`SELECT u.id,u.identifier,p.family,p."partNumber" model,c.name customer,COALESCE(f.finished,u."deliveredAt",u."updatedAt") "completedAt" FROM "ProductionUnit" u JOIN "ProductModel" p ON p.id=u."productModelId" LEFT JOIN "Customer" c ON c.id=u."customerId" LEFT JOIN LATERAL (SELECT max(s."endedAt") finished FROM "WorkflowRun" r JOIN "WorkflowStep" s ON s."runId"=r.id WHERE r."unitId"=u.id AND s.key='FINAL' AND s.status='APPROVED') f ON true WHERE f.finished IS NOT NULL OR u.status IN ('WAREHOUSE','DELIVERED') ORDER BY "completedAt" DESC,u.id LIMIT 5`),
    db.testedPart.findMany({take:5,orderBy:[{createdAt:"desc"},{id:"asc"}],select:{id:true,serial:true,result:true,testedAt:true,partModel:{select:{name:true,partNumber:true}}}})
  ]);
  return { recentDevices,recentParts,totalDevices:totals.reduce((n,t)=>n+t.count,0),producedDevices:produced.reduce((n,t)=>n+t.count,0),customerCount,modelStats,totalTasks: tasks.length, tasks: tasks.slice(0, 100), inProduction, warehouse, pendingApproval: units.reduce((n, u) => n + (u.workflows[0]?.steps.filter(s => s.status === "PENDING_APPROVAL").length ?? 0), 0), canConfigure: actor.permissions.includes("workflow.configure") };
}
