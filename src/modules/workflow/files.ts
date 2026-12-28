import { randomUUID, createHash } from "node:crypto";
import { registerWorkflowFile } from "@/modules/documents/core";
import { readUploadMetadata } from "@/modules/documents/read-upload";
import { mkdir, open, rename, unlink, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { productionMutation } from "@/modules/production/service";
import { attachmentName, logMime, safeLogName } from "@/modules/tested-parts/file-policy";
import { canRole, type StepDefinition } from "./policy";
import { bumpWorkflow, stepRecord, workflowActor, workflowEvent } from "./service";
function storageRoot() { return path.resolve(process.env.ATLAS_E2E === "1" ? `.cache/e2e-workflow-files-${process.env.ATLAS_E2E_PORT ?? "3100"}` : "storage/workflow"); }
export async function uploadFile(request: Request, stepId: string) {
  await requireActor("workflow.execute"); z.string().uuid().parse(stepId);
  request = await readUploadMetadata(request);
  const revision = z.coerce.number().int().min(0).parse(request.headers.get("x-step-revision") ?? -1), unitRevision = z.coerce.number().int().min(0).parse(request.headers.get("x-unit-revision") ?? -1);
  const limit = Number(process.env.ATLAS_MAX_UPLOAD_BYTES ?? 104857600); if (!Number.isSafeInteger(limit) || limit < 1) throw new AppError("محدودیت عملی فایل معتبر نیست.", 500);
  if (Number(request.headers.get("content-length")) > limit) throw new AppError("فایل از سقف عملی سرور بزرگ‌تر است.", 413);
  let name: string, title: string, description: string; try { name = safeLogName(decodeURIComponent(request.headers.get("x-file-name") ?? "")); title = z.string().trim().min(1).max(200).parse(decodeURIComponent(request.headers.get("x-file-title") ?? "")); description = z.string().trim().max(6000).parse(decodeURIComponent(request.headers.get("x-file-description") ?? "")); } catch { throw new AppError("نام، عنوان یا توضیح فایل معتبر نیست."); }
  // Authorize before accepting bytes, then check again under the write lock after streaming.
  const preliminary = await getDb().workflowStep.findUnique({ where: { id: stepId } }); const actor = await requireActor("workflow.execute");
  if (!preliminary || (preliminary.completionMode!=="HISTORICAL" && (preliminary.performedById !== actor.id || preliminary.status !== "IN_PROGRESS")) || !canRole(actor.roleCodes, (preliminary.definition as unknown as StepDefinition).executorRoles)) throw new AppError("بارگذاری فقط برای انجام‌دهنده مرحله در حال انجام مجاز است.", 403);
  const reader = request.body?.getReader(); if (!reader) throw new AppError("فایل خالی است.");
  const id = randomUUID(), root = storageRoot(), temporary = path.join(root, `${id}.upload`), destination = path.join(root, `${id}.bin`);
  await mkdir(root, { recursive: true }); const file = await open(temporary, "wx"); let size = 0, head = Buffer.alloc(0), mimeType = "application/octet-stream"; const hash = createHash("sha256");
  try {
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break; size += value.byteLength;
        if (size > limit) { await reader.cancel(); throw new AppError("حجم فایل از سقف عملی سرور بیشتر است.", 413); }
        const bytes = Buffer.from(value); hash.update(bytes); if (head.length < 8192) head = Buffer.concat([head, bytes.subarray(0, 8192 - head.length)]);
        let offset = 0; while (offset < bytes.length) offset += (await file.write(bytes, offset, bytes.length - offset)).bytesWritten;
      }
      if (!size) throw new AppError("فایل خالی است."); try { mimeType = logMime(name, head); } catch (e) { throw new AppError((e as Error).message); }
    } finally { await file.close(); reader.releaseLock(); }
    await rename(temporary, destination);
    return await productionMutation("workflow.execute", async (tx, actorId) => {
      const { step, unit, definition } = await stepRecord(tx, stepId, revision, unitRevision,false,true), actor = await workflowActor(tx, actorId);
      const historical=step.completionMode==="HISTORICAL";
      if ((historical ? step.key==="ORDER" : step.status !== "IN_PROGRESS" || step.performedById !== actorId) || !canRole(actor.roles, definition.executorRoles)) throw new AppError("مجوز بارگذاری مرحله تغییر کرده است.", 403);
      const historicalParts = historical && step.key === "PARTS";
      if (historicalParts && !(/\.xlsx$/i.test(name) && head.subarray(0,4).toString("hex")==="504b0304" || /\.xls$/i.test(name) && head.subarray(0,8).toString("hex")==="d0cf11e0a1b11ae1")) throw new AppError("فایل لیست قطعات باید اکسل باشد.");
      if (!historicalParts && definition.fileEnabled === false) throw new AppError("بارگذاری فایل برای این مرحله فعال نیست.");
      title = historicalParts ? "لیست قطعات سامانه" : definition.fileTitle || title;
      const saved = await tx.workflowFile.create({ data: { id, stepId, attempt: step.attempt, title, description, name, size, mimeType, sha256: hash.digest("hex"), createdById: actorId } });
      if(!historical) await registerWorkflowFile(tx, saved);
      if(!historical) await tx.workflowStep.update({ where: { id: stepId }, data: { revision: { increment: 1 } } });
      await workflowEvent(tx, actorId, step, unit, "FILE", title, { fileId: id, name, attempt: step.attempt }); await bumpWorkflow(tx, unit); return saved;
    });
  } catch (error) { await Promise.allSettled([unlink(temporary), unlink(destination)]); throw error; }
}
export async function downloadFile(id: string) {
  await requireActor(); z.string().uuid().parse(id); const meta = await getDb().workflowFile.findUnique({ where: { id,step:{run:{unit:{deletedAt:null}}} } }); if (!meta) throw new AppError("فایل پیدا نشد.", 404);
  const filename = path.join(storageRoot(), `${id}.bin`); try { if ((await stat(filename)).size !== meta.size) throw new Error(); } catch { throw new AppError("فایل روی دیسک موجود یا کامل نیست.", 404); }
  return new Response(Readable.toWeb(createReadStream(filename)) as ReadableStream, { headers: { "Content-Type": meta.mimeType, "Content-Length": String(meta.size), "Content-Disposition": `attachment; filename*=UTF-8''${attachmentName(meta.name)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" } });
}
