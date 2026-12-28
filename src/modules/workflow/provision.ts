import { bindChecklists } from "@/modules/checklists/core";
import { bindModelDocuments } from "@/modules/documents/core";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/http";
import { chooseTemplate, definitionsSchema, isOrderReceipt, type StepDefinition } from "./policy";
export async function receiveOrderForm(tx:Prisma.TransactionClient, orderId:string, file:{id:string;createdById:string|null;createdAt:Date;sha256:string}, unitId?:string) {
  const uploader=file.createdById;
  if(!uploader)return;
  const candidates = await tx.workflowStep.findMany({
    where:{position:0,key:"ORDER",status:"NOT_STARTED",checklistBinding:null,
      run:{cycle:1,unit:{OR:[{currentOrderId:orderId},{currentOrderId:null,orderId}],id:unitId,status:{in:["WAITING","WAREHOUSE","DELIVERED"]},workflows:{none:{cycle:{gt:1}}}},
        steps:{some:{position:{gt:0}}}}},
    select:{id:true,definition:true,run:{select:{unitId:true}}}
  });
  const targets=candidates.filter(s=>isOrderReceipt(s.definition as unknown as StepDefinition,0));
  if(!targets.length)return;
  const id={in:targets.map(s=>s.id)};
  const result=await tx.workflowStep.updateMany({where:{id,status:"NOT_STARTED"},
    data:{status:"IN_PROGRESS",attempt:1,revision:{increment:1},performedById:uploader,startedAt:file.createdAt}});
  if(result.count!==targets.length)throw new AppError("وضعیت مرحله سفارش تغییر کرد. دوباره تلاش کنید.",409);
  await tx.workflowStep.updateMany({where:{id,status:"IN_PROGRESS"},data:{status:"PENDING_APPROVAL",submittedAt:file.createdAt,evidence:file.sha256,revision:{increment:1}}});
  await tx.workflowStep.updateMany({where:{id,status:"PENDING_APPROVAL"},data:{status:"APPROVED",completionMode:"DIRECT",endedAt:file.createdAt,revision:{increment:1}}});
  await tx.workflowEvent.createMany({data:targets.map(s=>({stepId:s.id,action:"COMPLETE",reason:"دریافت خودکار فرم سفارش تولید",createdById:uploader,
    before:{status:"NOT_STARTED"},after:{status:"APPROVED",attempt:1,fileId:file.id}}))});
  await tx.productionUnit.updateMany({where:{id:{in:targets.map(s=>s.run.unitId)}},data:{revision:{increment:1}}});
}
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
