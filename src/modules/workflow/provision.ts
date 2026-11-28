import { bindChecklists } from "@/modules/checklists/core";
import { bindModelDocuments } from "@/modules/documents/core";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/http";
import { chooseTemplate, definitionsSchema } from "./policy";
export async function createWorkflow(tx: Prisma.TransactionClient, unit: { id: string; productModelId: string; productSnapshot: Prisma.JsonValue }, actorId: string | null, reason = "ایجاد مراحل از قالب تولید", templateId?: string) {
  const scopeKeys = [`MODEL:${unit.productModelId}`, `FAMILY:${(unit.productSnapshot as { family?: string }).family}`, "DEFAULT"];
  const candidates = await tx.workflowTemplate.findMany({ where: templateId ? { id: templateId } : { scopeKey: { in: scopeKeys } }, orderBy: { version: "desc" } });
  const template = chooseTemplate(candidates, scopeKeys, templateId);
  if (!template || !scopeKeys.includes(template.scopeKey)) throw new AppError("قالب مراحل معتبر و سازگار با دستگاه پیدا نشد.");
  const definitions = definitionsSchema.parse(template.steps);
  const previous = await tx.workflowRun.findFirst({ where: { unitId: unit.id }, orderBy: { cycle: "desc" } });
  const run = await tx.workflowRun.create({ data: { unitId: unit.id, cycle: (previous?.cycle ?? 0) + 1, templateId: template.id, createdById: actorId, reason, steps: { create: definitions.map((d, position) => ({ key: d.key, position, definition: d })) } }, include: { steps: { orderBy: { position: "asc" } } } });
  await bindChecklists(tx, unit, run.steps); await bindModelDocuments(tx, unit.productModelId, run.steps, actorId); return run;
}
