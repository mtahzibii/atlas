import { configuredProductFilter } from "@/modules/catalog/retirement";
import { paginationSchema } from "@/lib/pagination";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { productionMutation, recordEvent } from "@/modules/production/service";
import { stepRecord, workflowActor, bumpWorkflow, workflowEvent } from "@/modules/workflow/service";
import { canRole, type StepDefinition } from "@/modules/workflow/policy";
import { Prisma } from "@/generated/prisma/client";
import { linkSchema, normalizeSearch, reason } from "./policy";
const person = { id: true, displayName: true };
export const versionInclude = { createdBy: { select: person }, document: { include: { versions: { orderBy: { version: "desc" as const } } } } };
export const linkInclude = { removal: { include: { createdBy: { select: person } } }, version: { include: versionInclude }, createdBy: { select: person }, productModel: { select: { id: true, partNumber: true } }, unit: { select: { id: true, identifier: true, identifierSequence: true } }, step: { select: { id: true, key: true, attempt: true, run: { select: { cycle: true, unit: { select: { id: true, identifier: true, identifierSequence: true } } } } } } };
export async function writableStep(tx: Prisma.TransactionClient, actorId: string, id: string, stepRev: number, unitRev: number, guideOnly = false) {
  const data = await stepRecord(tx, id, stepRev, unitRev), actor = await workflowActor(tx, actorId);
  const own = actor.permissions.includes("workflow.execute") && data.step.performedById === actorId && canRole(actor.roles, data.definition.executorRoles) && data.step.status === "IN_PROGRESS";
  const beforeStart = guideOnly && actor.permissions.includes("documents.manage") && data.step.status === "NOT_STARTED" && data.step.attempt === 0;
  if (!own && !beforeStart) throw new AppError("ویرایش سند فقط برای انجام‌دهنده تلاش جاری، یا اتصال راهنما توسط مدیر پیش از شروع مجاز است.", 403);
  return data;
}
export async function documentList(input: unknown) {
  const actor = await requireActor(), f = z.object({ q: z.string().trim().max(100).regex(/^[^\x00]*$/).default(""), ...paginationSchema.shape }).parse(input), db = getDb();
  const q = normalizeSearch(f.q), matches = q ? await db.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT d.id FROM "Document" d WHERE atlas_search_match(d.title,${q}) OR EXISTS(SELECT 1 FROM "DocumentVersion" v WHERE v."documentId"=d.id AND atlas_search_match(concat_ws(' ',v.title,v.name,v.description),${q}))`) : [];
  const where: Prisma.DocumentWhereInput = q ? { id: { in: matches.map(r => r.id) } } : {};
  const [total, items] = await db.$transaction([db.document.count({ where }), db.document.findMany({ where, include: { versions: { orderBy: { version: "desc" }, include: { createdBy: { select: person } } } }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], skip: (f.page - 1) * f.pageSize, take: f.pageSize })]);
  return { total, items, page: f.page, canManage: actor.permissions.includes("documents.manage") };
}
export async function documentDetail(id: string) { await requireActor(); z.string().uuid().parse(id); const row = await getDb().document.findUnique({ where: { id }, include: { versions: { orderBy: { version: "desc" }, include: { createdBy: { select: person }, links: { include: linkInclude } } } } }); if (!row) throw new AppError("سند پیدا نشد.", 404); return row; }
export async function documentOptions(q: string) {
  await requireActor("documents.manage"); z.string().max(100).parse(q); const db = getDb();
  const [products, units, templates] = await Promise.all([db.productModel.findMany({ where: { active: true, ...await configuredProductFilter(db) }, select: { id: true, partNumber: true, name: true, family: true } }), q.length >= 2 ? db.productionUnit.findMany({ where: { identifier: { contains: q, mode: "insensitive" } }, select: { id: true, identifier: true, identifierSequence: true, revision: true }, take: 25 }) : [], db.workflowTemplate.findMany({ select: { steps: true }, orderBy: { version: "asc" } })]);
  const steps = [...new Map(templates.flatMap(t => (t.steps as unknown as { key: string; title: string }[]).map(s => [s.key, s] as const))).values()];
  return { products, units, steps };
}
export async function contextDocuments(target: "STEP" | "UNIT" | "MODEL", id: string) {
  const actor = await requireActor(); z.string().uuid().parse(id); const db = getDb();
  return db.$transaction(async tx => {
    const step = target === "STEP" ? await tx.workflowStep.findUnique({ where: { id }, include: { run: { include: { unit: true } } } }) : null;
    const unit = target === "UNIT" ? await tx.productionUnit.findUnique({ where: { id } }) : step?.run.unit ?? null;
    if (target === "STEP" && !step || target === "UNIT" && !unit || target === "MODEL" && !await tx.productModel.count({ where: { id } })) throw new AppError("هدف اسناد پیدا نشد.", 404);
    const latest = step ? await tx.workflowRun.findFirst({ where: { unitId: step.run.unitId }, orderBy: { cycle: "desc" }, select: { id: true } }) : null;
    const own = !!step && latest?.id === step.runId && !["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"].includes(unit!.status) && step.status === "IN_PROGRESS" && step.performedById === actor.id && actor.permissions.includes("workflow.execute") && canRole(actor.roleCodes, (step.definition as unknown as StepDefinition).executorRoles);
    const canAttach = target === "STEP" ? own || !!step && latest?.id === step.runId && step.status === "NOT_STARTED" && step.attempt === 0 && actor.permissions.includes("documents.manage") && !["PAUSED", "CANCELLED", "WAREHOUSE", "DELIVERED"].includes(unit!.status) : actor.permissions.includes("documents.manage");
    const where: Prisma.DocumentLinkWhereInput = target === "STEP" ? { stepId: id } : target === "UNIT" ? { OR: [{ unitId: id }, { step: { run: { unitId: id } } }] } : { productModelId: id };
    const links = await tx.documentLink.findMany({ where, include: linkInclude, orderBy: { createdAt: "desc" } });
    return { target, targetId: id, links, step: step ? { id, attempt: step.attempt, revision: step.revision, status: step.status } : null, unit: unit ? { id: unit.id, revision: unit.revision } : null, canAttach, canUpload: own, canManage: actor.permissions.includes("documents.manage") };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
}
export async function attachVersion(input: unknown) {
  const data = linkSchema.parse(input), current = await requireActor(), permission = data.target === "STEP" ? "workflow.execute" : "documents.manage";
  // Managers can prepare a guide before its performer is assigned.
  return productionMutation(data.target === "STEP" && current.permissions.includes("documents.manage") ? "documents.manage" : permission, async (tx, actorId) => {
    const version = await tx.documentVersion.findUnique({ where: { id: data.versionId }, include: { document: true } }); if (!version) throw new AppError("نسخه سند پیدا نشد.", 404);
    const results = [];
    for (const targetId of data.targetIds) {
      const stepData = data.target === "STEP" ? await writableStep(tx, actorId, targetId, data.expectedStepRevision!, data.expectedUnitRevision!, true) : null;
      const unit = data.target === "UNIT" ? await tx.productionUnit.findUnique({ where: { id: targetId } }) : null;
      if (data.target === "UNIT" && !unit || data.target === "MODEL" && !await tx.productModel.count({ where: { id: targetId, active: true } })) throw new AppError("هدف فعال معتبر نیست.");
      if (unit && unit.revision !== data.expectedUnitRevision) throw new AppError("اطلاعات دستگاه تغییر کرده است.", 409);
      if (data.target === "MODEL") { const templates = await tx.workflowTemplate.findMany({ select: { steps: true } }); if (!templates.some(t => Array.isArray(t.steps) && t.steps.some(s => s && typeof s === "object" && "key" in s && s.key === data.stepKey))) throw new AppError("مرحله انتخاب‌شده در قالب‌های تولید موجود نیست."); }
      const evidence = !!stepData && stepData.step.status === "IN_PROGRESS" && version.document.originStepId === targetId && version.document.originAttempt === stepData.step.attempt && version.createdById === stepData.step.performedById;
      const scope = data.target === "STEP" ? { stepId: targetId, attempt: stepData!.step.attempt } : data.target === "UNIT" ? { unitId: targetId } : { productModelId: targetId, stepKey: data.stepKey! };
      const old = await tx.documentLink.findMany({ where: { ...scope, target: data.target, version: { documentId: version.documentId }, removal: null } });
      if (old.some(l => l.versionId === version.id)) { results.push(old.find(l => l.versionId === version.id)!); continue; }
      for (const link of old) await tx.documentLinkRemoval.create({ data: { linkId: link.id, reason: `جایگزینی نسخه سند: ${data.reason}`, createdById: actorId } });
      const link = await tx.documentLink.create({ data: { versionId: version.id, target: data.target, purpose: evidence ? "EVIDENCE" : "GUIDE", ...scope, reason: data.reason, createdById: actorId } }); results.push(link);
      if (stepData) { if (stepData.step.status === "IN_PROGRESS") await tx.workflowStep.update({ where: { id: targetId }, data: { revision: { increment: 1 } } }); await workflowEvent(tx, actorId, stepData.step, stepData.unit, "DOCUMENT", data.reason, { linkId: link.id, versionId: version.id, purpose: link.purpose }); await bumpWorkflow(tx, stepData.unit); }
      else if (unit) { await tx.productionUnit.update({ where: { id: unit.id }, data: { revision: { increment: 1 } } }); await tx.productionOrder.update({ where: { id: unit.orderId }, data: { revision: { increment: 1 } } }); await recordEvent(tx, actorId, unit, unit.orderId, "DOCUMENT_LINKED", data.reason, undefined, { linkId: link.id, versionId: version.id }); }
    }
    return results;
  });
}
export async function removeLink(id: string, input: unknown) {
  z.string().uuid().parse(id); const data = z.object({ reason, expectedStepRevision: z.number().int().min(0).optional(), expectedUnitRevision: z.number().int().min(0).optional() }).parse(input);
  const existing = await getDb().documentLink.findUnique({ where: { id } }); if (!existing) throw new AppError("اتصال پیدا نشد.", 404);
  const actor = await requireActor();
  return productionMutation(existing.target === "STEP" && !actor.permissions.includes("documents.manage") ? "workflow.execute" : "documents.manage", async (tx, actorId) => {
    const link = await tx.documentLink.findUniqueOrThrow({ where: { id }, include: { removal: true } }); if (link.removal) throw new AppError("اتصال قبلاً برداشته شده است.", 409);
    const stepData = link.stepId ? await writableStep(tx, actorId, link.stepId, data.expectedStepRevision ?? -1, data.expectedUnitRevision ?? -1, true) : null;
    if (stepData && stepData.step.attempt !== link.attempt) throw new AppError("اسناد تلاش‌های پیشین فقط خواندنی هستند.", 403);
    if (link.unitId) { const unit = await tx.productionUnit.findUniqueOrThrow({ where: { id: link.unitId } }); if (unit.revision !== data.expectedUnitRevision) throw new AppError("اطلاعات دستگاه تغییر کرده است.", 409); await bumpWorkflow(tx, unit); await recordEvent(tx, actorId, unit, unit.orderId, "DOCUMENT_UNLINKED", data.reason, undefined, { linkId: id }); }
    const removal = await tx.documentLinkRemoval.create({ data: { linkId: id, reason: data.reason, createdById: actorId } });
    if (stepData) { if (stepData.step.status === "IN_PROGRESS") await tx.workflowStep.update({ where: { id: stepData.step.id }, data: { revision: { increment: 1 } } }); await workflowEvent(tx, actorId, stepData.step, stepData.unit, "DOCUMENT", data.reason, { removedLinkId: id }); await bumpWorkflow(tx, stepData.unit); }
    return removal;
  });
}
