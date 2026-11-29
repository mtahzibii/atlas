import { createHash } from "node:crypto";
import type { Prisma, WorkflowStep } from "@/generated/prisma/client";
import { AppError } from "@/lib/http";
import { chooseTemplate } from "../workflow/policy";
import { applicability, assertAnswers, checklistDefaults, initialAnswers, sectionsSchema, type Answer, type Facts, type Sections } from "./policy";
type Tx = Prisma.TransactionClient;
export const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
function canonical(v: unknown): unknown { if (v instanceof Date) return v.toISOString(); if (Array.isArray(v)) return v.map(canonical); if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map(key => [key, canonical((v as Record<string, unknown>)[key])])); return v; }
export const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
export type Context = { header: { identifier: string; customerName: string; productionStartedAt: string | null; model: string; partNumber: string; family: string; ipmiIp: string; internalIp: string }; facts: Facts; references: { partModelId: string; partNumber: string; version: number; values: { key: string; label: string; value: string }[] }[]; factsHash: string; capturedAt: string };
export async function material(tx: Tx, unitId: string) {
  const unit = await tx.productionUnit.findUniqueOrThrow({ where: { id: unitId }, include: { customer: { select: { name: true } } } });
  const product = unit.productSnapshot as { name?: string; partNumber?: string; family?: string; chassisBrand?: string; controllerModel?: string };
  const parts = await tx.unitComponent.findMany({ where: { unitId, removedAt: null }, include: { partModel: { include: { category: true } } }, orderBy: { id: "asc" } });
  const header = { identifier: unit.identifier, customerName: unit.customer?.name ?? "بدون مشتری", productionStartedAt: unit.productionStartedAt?.toISOString() ?? null, model: product.name ?? "", partNumber: product.partNumber ?? "", family: product.family ?? "", ipmiIp: unit.ipmiIp, internalIp: unit.internalIp };
  const facts: Facts = { productModelId: unit.productModelId, family: product.family ?? "", chassisBrand: product.chassisBrand ?? "", controllerModels: [...new Set([product.controllerModel ?? "", ...parts.filter(p => /raid|controller|کنترلر|^RC$/i.test(p.partModel.category.name)).flatMap(p => [p.partModel.name, p.partModel.partNumber])].filter(Boolean))], partModelIds: [...new Set(parts.map(p => p.partModelId))].sort() };
  return { header, facts, factsHash: digest({ header, facts, parts: parts.map(p => p.id), customerId: unit.customerId }), parts };
}
export async function captureContext(tx: Tx, unitId: string): Promise<Context> {
  const m = await material(tx, unitId);
  const records = await tx.checklistReference.findMany({ where: { partModelId: { in: m.facts.partModelIds } }, include: { partModel: { select: { partNumber: true } } }, orderBy: { version: "desc" } });
  const references = m.facts.partModelIds.flatMap(id => { const r = records.find(r => r.partModelId === id); return r ? [{ partModelId: id, partNumber: r.partModel.partNumber, version: r.version, values: r.values as unknown as Context["references"][number]["values"] }] : []; });
  return { header: m.header, facts: m.facts, factsHash: m.factsHash, references, capturedAt: new Date().toISOString() };
}
export async function bindChecklists(tx: Tx, unit: { id: string; productModelId: string; productSnapshot: Prisma.JsonValue }, steps: { id: string; key: string; definition: Prisma.JsonValue }[]) {
  const scopes = [`MODEL:${unit.productModelId}`, `FAMILY:${(unit.productSnapshot as { family?: string }).family}`, "DEFAULT"];
  const templates = await tx.checklistTemplate.findMany({ where: { scopeKey: { in: scopes } }, orderBy: { version: "desc" } });
  for (const step of steps) {
    const d = step.definition as { checklistCode?: string | null }, code = d.checklistCode === undefined ? checklistDefaults[step.key] : d.checklistCode;
    if (!code) continue;
    const template = chooseTemplate(templates.filter(t => t.code === code), scopes);
    if (!template) throw new AppError("قالب چک‌لیست متصل به مرحله برای این دستگاه موجود نیست.");
    await tx.checklistBinding.create({ data: { stepId: step.id, templateId: template.id } });
  }
}
export async function beginChecklist(tx: Tx, step: WorkflowStep, unitId: string, actorId: string) {
  const binding = await tx.checklistBinding.findUnique({ where: { stepId: step.id }, include: { template: true } }); if (!binding) return;
  const context = await captureContext(tx, unitId), sections = sectionsSchema.parse(binding.template.sections);
  await tx.checklistInstance.create({ data: { bindingId: binding.id, attempt: step.attempt, answers: json(initialAnswers(sections, context.facts)), context: json(context), factsHash: context.factsHash, modifiedById: actorId } });
}
export async function assertChecklistComplete(tx: Tx, step: WorkflowStep, unitId: string) {
  const binding = await tx.checklistBinding.findUnique({ where: { stepId: step.id }, include: { template: true } }); if (!binding) return false;
  const instance = await tx.checklistInstance.findUnique({ where: { bindingId_attempt: { bindingId: binding.id, attempt: step.attempt } } });
  if (!instance) throw new AppError("چک‌لیست تلاش جاری ایجاد نشده است؛ مرحله را برای اجرای مجدد برگردانید.");
  if ((await material(tx, unitId)).factsHash !== instance.factsHash) throw new AppError("اطلاعات دستگاه یا قطعات تغییر کرده است؛ چک‌لیست را با ثبت سابقه بازخوانی و دوباره تکمیل کنید.", 409);
  try { assertAnswers(sectionsSchema.parse(binding.template.sections), (instance.context as unknown as Context).facts, instance.answers as unknown as Answer[], true); } catch (e) { throw new AppError((e as Error).message); }
  return true;
}
export type DocumentContent = { completionMode?: "DIRECT"; title: string; code: string; templateVersion: number; documentVersion: number; isSample: boolean; attempt: number; context: Context; sections: Sections; answers: Answer[]; performer: { id: string; name: string; at: string }; approver: { id: string; name: string; at: string } | null };
export async function sealChecklist(tx: Tx, step: WorkflowStep, unitId: string, actorId: string, approved: boolean, direct = false) {
  const binding = await tx.checklistBinding.findUnique({ where: { stepId: step.id }, include: { template: true } }); if (!binding) return;
  const instance = await tx.checklistInstance.findUniqueOrThrow({ where: { bindingId_attempt: { bindingId: binding.id, attempt: step.attempt } } });
  const performer = await tx.user.findUniqueOrThrow({ where: { id: step.performedById! }, select: { id: true, displayName: true } });
  const actor = await tx.user.findUniqueOrThrow({ where: { id: actorId }, select: { id: true, displayName: true } }); const now = new Date();
  const submitted = approved ? await tx.checklistDocument.findFirstOrThrow({ where: { instanceId: instance.id, version: 1 } }) : null;
  const content: DocumentContent = approved ? { ...(submitted!.content as unknown as DocumentContent), documentVersion: 2, approver: { id: actor.id, name: actor.displayName, at: now.toISOString() } } : { ...(direct?{completionMode:"DIRECT" as const}:{}), title: binding.template.title, code: binding.template.code, templateVersion: binding.template.version, documentVersion: 1, isSample: binding.template.isSample, attempt: step.attempt, context: instance.context as unknown as Context, sections: sectionsSchema.parse(binding.template.sections), answers: instance.answers as unknown as Answer[], performer: { id: performer.id, name: performer.displayName, at: now.toISOString() }, approver: null };
  await tx.checklistInstance.update({ where: { id: instance.id }, data: { revision: { increment: 1 }, ...(approved ? { approvedAt: now, approvedById: actorId } : { submittedAt: now, submittedById: actorId }) } });
  const document = await tx.checklistDocument.create({ data: { instanceId: instance.id, version: content.documentVersion, content: json(content), sha256: digest(content), createdById: actorId } });
  await tx.checklistEvent.create({ data: { instanceId: instance.id, action: approved ? "APPROVED" : "SUBMITTED", reason: approved ? "تأیید مستقل چک‌لیست همراه مرحله" : "ثبت سند نسخه‌دار چک‌لیست همراه ارسال مرحله", before: json({ revision: instance.revision }), after: json({ documentId: document.id, version: document.version, sha256: document.sha256 }), createdById: actorId } });
}

// A pre-existing submitted PDF stays immutable. Directly completing that attempt
// adds a new performer-completed version without inventing a second signature.
export async function completeSubmittedChecklist(tx: Tx, step: WorkflowStep, actorId: string) {
  const binding=await tx.checklistBinding.findUnique({where:{stepId:step.id}});if(!binding)return;
  const instance=await tx.checklistInstance.findUniqueOrThrow({where:{bindingId_attempt:{bindingId:binding.id,attempt:step.attempt}}});
  const original=await tx.checklistDocument.findFirstOrThrow({where:{instanceId:instance.id,version:1}});
  const content:DocumentContent={...(original.content as unknown as DocumentContent),documentVersion:2,completionMode:"DIRECT",approver:null};
  const document=await tx.checklistDocument.create({data:{instanceId:instance.id,version:2,content:json(content),sha256:digest(content),createdById:actorId}});
  await tx.checklistEvent.create({data:{instanceId:instance.id,action:"COMPLETED",reason:"تکمیل مستقیم تلاش ارسال‌شده توسط انجام‌دهنده",before:json({documentId:original.id,sha256:original.sha256}),after:json({documentId:document.id,version:2,sha256:document.sha256}),createdById:actorId}});
}

