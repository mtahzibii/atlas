import { configuredProductFilter } from "@/modules/catalog/retirement";
import { paginationSchema } from "@/lib/pagination";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { productionMutation } from "@/modules/production/service";
import { bumpWorkflow, stepRecord, workflowActor, workflowEvent } from "@/modules/workflow/service";
import { canRole } from "@/modules/workflow/policy";
import { answerSchema, applicability, assertAnswers, initialAnswers, referenceSchema, sectionsSchema, templateSchema, type Answer } from "./policy";
import { captureContext, digest, json, material, type Context } from "./core";
export async function stepChecklist(id: string) {
  const actor = await requireActor(); z.string().uuid().parse(id); const db = getDb();
  return db.$transaction(async tx => {
    const step = await tx.workflowStep.findUnique({ where: { id }, include: { run: { include: { unit: true } }, checklistBinding: { include: { template: true, instances: { orderBy: { attempt: "desc" }, include: { documents: { orderBy: { version: "desc" } }, events: { include: { createdBy: { select: { displayName: true } } }, orderBy: { createdAt: "asc" } } } } } } } });
    if (!step) throw new AppError("مرحله پیدا نشد.", 404);
    const latest = await tx.workflowRun.findFirst({ where: { unitId: step.run.unitId }, orderBy: { cycle: "desc" }, select: { id: true } });
    const d = step.definition as { executorRoles: string[] };
    const canEdit = latest?.id === step.runId && !["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"].includes(step.run.unit.status) && step.status === "IN_PROGRESS" && step.performedById === actor.id && actor.permissions.includes("workflow.execute") && canRole(actor.roleCodes, d.executorRoles);
    return { stepId: step.id, attempt: step.attempt, stepRevision: step.revision, unitRevision: step.run.unit.revision, binding: step.checklistBinding, canEdit };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
export async function saveAnswers(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = z.object({ expectedRevision: z.number().int().min(0), expectedStepRevision: z.number().int().min(0), expectedUnitRevision: z.number().int().min(0), action: z.enum(["SAVE", "REFRESH"]).default("SAVE"), reason: z.string().trim().min(3).max(3000), answers: z.array(answerSchema).max(400).default([]) }).parse(input);
  return productionMutation("workflow.execute", async (tx, actorId) => {
    const instance = await tx.checklistInstance.findUnique({ where: { id }, include: { binding: { include: { template: true } } } }); if (!instance) throw new AppError("چک‌لیست پیدا نشد.", 404);
    const { step, unit, definition } = await stepRecord(tx, instance.binding.stepId, data.expectedStepRevision, data.expectedUnitRevision), actor = await workflowActor(tx, actorId);
    if (step.status !== "IN_PROGRESS" || step.performedById !== actorId || !canRole(actor.roles, definition.executorRoles) || step.attempt !== instance.attempt || instance.submittedAt) throw new AppError("ویرایش فقط برای انجام‌دهنده تلاش جاری و پیش از ارسال مجاز است.", 403);
    if (instance.revision !== data.expectedRevision) throw new AppError("نسخه چک‌لیست تغییر کرده است.", 409);
    const sections = sectionsSchema.parse(instance.binding.template.sections); let context = instance.context as unknown as Context, answers: Answer[];
    if (data.action === "REFRESH") { context = await captureContext(tx, unit.id); answers = initialAnswers(sections, context.facts); }
    else {
      if ((await material(tx, unit.id)).factsHash !== instance.factsHash) throw new AppError("اطلاعات دستگاه یا قطعات تغییر کرده‌اند؛ بازخوانی فرم لازم است.", 409);
      try { assertAnswers(sections, context.facts, data.answers); } catch (e) { throw new AppError((e as Error).message); }
      const previous = instance.answers as unknown as Answer[];
      const editor = await tx.user.findUniqueOrThrow({ where: { id: actorId }, select: { displayName: true } });
      answers = initialAnswers(sections, context.facts).map(initial => {
        if (initial.automatic) return initial;
        const value = data.answers.find(a => a.itemId === initial.itemId) ?? previous.find(a => a.itemId === initial.itemId) ?? initial, before = previous.find(a => a.itemId === initial.itemId);
        if (before && before.state === value.state && before.value === value.value && before.note === value.note) return before;
        return { ...value, updatedAt: new Date().toISOString(), updatedById: actorId, updatedByName: editor.displayName, automatic: false };
      });
    }
    const after = await tx.checklistInstance.update({ where: { id }, data: { answers: json(answers), context: json(context), factsHash: context.factsHash, revision: { increment: 1 }, modifiedById: actorId } });
    await tx.checklistEvent.create({ data: { instanceId: id, action: data.action, reason: data.reason, before: json({ answers: instance.answers, context: instance.context }), after: json({ answers, context }), createdById: actorId } });
    await tx.workflowStep.update({ where: { id: step.id }, data: { revision: { increment: 1 } } }); await workflowEvent(tx, actorId, step, unit, "CHECKLIST", data.reason, { instanceId: id, revision: after.revision }); await bumpWorkflow(tx, unit); return { id, revision: after.revision };
  });
}
export async function options() {
  const actor=await requireActor();
  const reorderOnly=!actor.permissions.includes("checklists.configure");
  if(reorderOnly&&!actor.permissions.includes("checklists.reorder"))throw new AppError("اجازه مدیریت چک‌لیست را ندارید.",403);
  const db = getDb();
  const [templates, products, parts, categories, references] = await Promise.all([db.checklistTemplate.findMany({ orderBy: [{ code: "asc" }, { scopeKey: "asc" }, { version: "desc" }] }), db.productModel.findMany({ where: { active: true, ...await configuredProductFilter(db) }, select: { id: true, partNumber: true, family: true } }), db.partModel.findMany({ where: { active: true }, select: { id: true, categoryId: true, name: true, partNumber: true } }), db.partCategory.findMany({ where: { active: true }, select: { id: true, name: true } }), db.checklistReference.findMany({ orderBy: { version: "desc" } })]);
  return { templates, products, parts:reorderOnly?[]:parts, categories:reorderOnly?[]:categories, references:reorderOnly?[]:references,reorderOnly };
}
export async function publish(input: unknown) {
  const data = templateSchema.parse(input);
  const actor=await requireActor();
  const reorderOnly=!actor.permissions.includes("checklists.configure");
  return productionMutation(reorderOnly?"checklists.reorder":"checklists.configure", async (tx, actorId) => {
    const ids = [...new Set(data.sections.flatMap(s => s.items.flatMap(i => [...i.condition.partModelIds, ...(i.referencePartModelId ? [i.referencePartModelId] : [])])))];
    if (await tx.partModel.count({ where: { id: { in: ids } } }) !== ids.length) throw new AppError("مدل قطعه در شرط یا مرجع نامعتبر است.");
    const products = [...new Set(data.sections.flatMap(s => s.items.flatMap(i => i.condition.productModelIds)).concat(data.scopeKey.startsWith("MODEL:") ? [data.scopeKey.slice(6)] : []))];
    if (await tx.productModel.count({ where: { id: { in: products } } }) !== products.length) throw new AppError("مدل محصول نامعتبر است.");
    const latest = await tx.checklistTemplate.findFirst({ where: { code: data.code, scopeKey: data.scopeKey }, orderBy: { version: "desc" } }); if ((latest?.version ?? 0) !== data.expectedLatestVersion) throw new AppError("نسخه قالب تغییر کرده است؛ دوباره دریافت کنید.", 409);
    if(reorderOnly){
      const canonical=(s:z.output<typeof sectionsSchema>)=>JSON.stringify(s.map(section=>({...section,items:[...section.items].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)})));
      if(!latest||latest.title!==data.title||latest.isSample!==data.isSample||canonical(sectionsSchema.parse(latest.sections))!==canonical(data.sections))
        throw new AppError("فقط ترتیب آیتم‌های همان بخش قابل تغییر است.",403);
    }
    return tx.checklistTemplate.create({ data: { code: data.code, scopeKey: data.scopeKey, version: data.expectedLatestVersion + 1, title: data.title, isSample: data.isSample, reason: data.reason, sections: json(data.sections), createdById: actorId } });
  });
}
export async function publishReference(input: unknown) {
  const data = referenceSchema.parse(input);
  return productionMutation("checklists.configure", async (tx, actorId) => {
    if (!await tx.partModel.count({ where: { id: data.partModelId, active: true } })) throw new AppError("مدل قطعه فعال را انتخاب کنید.");
    const latest = await tx.checklistReference.findFirst({ where: { partModelId: data.partModelId }, orderBy: { version: "desc" } }); if ((latest?.version ?? 0) !== data.expectedLatestVersion) throw new AppError("نسخه مرجع تغییر کرده است.", 409);
    return tx.checklistReference.create({ data: { partModelId: data.partModelId, version: data.expectedLatestVersion + 1, values: json(data.values), reason: data.reason, createdById: actorId } });
  });
}
export async function documents(q: string, pagination: unknown = {}) {
  const actor = await requireActor(); const term = z.string().trim().max(100).parse(q), db = getDb();
  const templates = await db.checklistTemplate.findMany({where:{scopeKey:"DEFAULT",isSample:false,code:{in:["HW_INSTALL","HW_CHECK","SW_INSTALL","SW_CHECK","FINAL"]}},orderBy:[{code:"asc"},{version:"desc"}]});
  const { page, pageSize } = paginationSchema.parse(pagination);
  const where = term ? { instance: { binding: { step: { run: { unit: { identifier: { contains: term, mode: "insensitive" as const } } } } } } } : {};
  const [total, items] = await db.$transaction([db.checklistDocument.count({ where }), db.checklistDocument.findMany({ where, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ createdAt: "desc" }, { id: "asc" }], include: { instance: { select: { attempt: true, binding: { select: { template: { select: { title: true } }, step: { select: { run: { select: { unit: { select: { id: true, identifier: true, identifierSequence: true } } } } } } } } } } } })]); return { templates: [...new Map(templates.slice().reverse().map(t=>[t.code,t])).values()], items, total, canConfigure: actor.permissions.includes("checklists.configure") };
}
export async function documentData(id: string) { await requireActor(); z.string().uuid().parse(id); const row = await getDb().checklistDocument.findUnique({ where: { id } }); if (!row) throw new AppError("سند پیدا نشد.", 404); if (digest(row.content) !== row.sha256) throw new AppError("یکپارچگی سند قابل تأیید نیست.", 500); return row; }
