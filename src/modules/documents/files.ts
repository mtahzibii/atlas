import { randomUUID, createHash } from "node:crypto";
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
import { writableStep } from "./service";
import { byteRange, previewKind } from "./policy";
import { readUploadMetadata } from "./read-upload";
const root = (area: string) => path.resolve(process.env.ATLAS_E2E === "1" ? `.cache/e2e-${area === "WORKFLOW" ? "workflow-files" : "documents"}-${process.env.ATLAS_E2E_PORT ?? "3100"}` : `storage/${area === "WORKFLOW" ? "workflow" : "documents"}`);
function header(request: Request, key: string, fallback = "") { try { return decodeURIComponent(request.headers.get(key) ?? fallback); } catch { throw new AppError("عنوان یا مشخصات فایل معتبر نیست."); } }
// DOC-03/07: stream files to UUID paths; the configured operational limit is not a product-level cap.
export async function uploadVersion(request: Request, documentId?: string) {
  const actor = await requireActor(), db = getDb(); if (documentId) z.string().uuid().parse(documentId);
  const document = documentId ? await db.document.findUnique({ where: { id: documentId } }) : null;
  if (documentId && !document) throw new AppError("سند پیدا نشد.", 404);
  const manage = actor.permissions.includes("documents.manage");
  if (!manage && (!document?.originStepId || !actor.permissions.includes("workflow.execute"))) throw new AppError("مجوز بارگذاری سند ندارید.", 403);
  request = await readUploadMetadata(request);
  const stepRevision = Number(request.headers.get("x-step-revision") ?? -1), unitRevision = Number(request.headers.get("x-unit-revision") ?? -1);
  if (!manage) {
    if (!document?.originStepId || !actor.permissions.includes("workflow.execute")) throw new AppError("مجوز بارگذاری سند ندارید.", 403);
    await db.$transaction(async tx => { const { step } = await writableStep(tx, actor.id, document.originStepId!, stepRevision, unitRevision); if (step.attempt !== document.originAttempt) throw new AppError("سند تلاش قبلی فقط خواندنی است.", 403); });
  }
  const expected = z.coerce.number().int().min(0).parse(request.headers.get("x-document-version") ?? (document ? -1 : 0));
  let name: string; try { name = safeLogName(header(request, "x-file-name")); } catch { throw new AppError("نام فایل معتبر نیست."); }
  const title = z.string().trim().min(1).max(200).parse(header(request, "x-file-title", document?.title));
  const description = z.string().trim().max(6000).parse(header(request, "x-file-description")), reason = z.string().trim().min(3).max(3000).parse(header(request, "x-change-reason", "بارگذاری نسخه سند"));
  const limit = Number(process.env.ATLAS_MAX_UPLOAD_BYTES ?? 104857600); if (!Number.isSafeInteger(limit) || limit < 1) throw new AppError("محدودیت عملی بارگذاری معتبر نیست.", 500);
  if (Number(request.headers.get("content-length")) > limit) throw new AppError("حجم فایل از سقف عملی سرور بیشتر است.", 413);
  const reader = request.body?.getReader(); if (!reader) throw new AppError("فایل خالی است.");
  const id = randomUUID(), folder = root("DOCUMENT"), temporary = path.join(folder, `${id}.upload`), destination = path.join(folder, `${id}.bin`);
  await mkdir(folder, { recursive: true }); const file = await open(temporary, "wx"), hash = createHash("sha256"); let size = 0, head = Buffer.alloc(0), mimeType = "application/octet-stream";
  try {
    try { while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (!Number.isSafeInteger(size) || size > limit) { await reader.cancel(); throw new AppError("حجم فایل از سقف عملی سرور بیشتر است.", 413); } const bytes = Buffer.from(value); hash.update(bytes); if (head.length < 8192) head = Buffer.concat([head, bytes.subarray(0, 8192 - head.length)]); let offset = 0; while (offset < bytes.length) offset += (await file.write(bytes, offset, bytes.length - offset)).bytesWritten; }
      if (!size) throw new AppError("فایل خالی است."); try { mimeType = logMime(name, head); } catch (e) { throw new AppError((e as Error).message); }
    } finally { await file.close(); reader.releaseLock(); }
    await rename(temporary, destination);
    return await productionMutation(manage ? "documents.manage" : "workflow.execute", async (tx, actorId) => {
      if (!manage) { const { step } = await writableStep(tx, actorId, document!.originStepId!, stepRevision, unitRevision); if (step.attempt !== document!.originAttempt) throw new AppError("سند تلاش قبلی قابل تغییر نیست.", 403); }
      const latest = documentId ? await tx.documentVersion.findFirst({ where: { documentId }, orderBy: { version: "desc" } }) : null;
      if ((latest?.version ?? 0) !== expected) throw new AppError("نسخه جدیدتری ثبت شده است؛ فهرست سند را دوباره دریافت کنید.", 409);
      const doc = document ?? await tx.document.create({ data: { title, createdById: actorId } });
      return tx.documentVersion.create({ data: { id, documentId: doc.id, version: expected + 1, title, description, reason, name, size, mimeType, sha256: hash.digest("hex"), storageArea: "DOCUMENT", createdById: actorId } });
    });
  } catch (e) { await Promise.allSettled([unlink(temporary), unlink(destination)]); throw e; }
}
export async function fileResponse(request: Request, id: string, preview = false, headOnly = false) {
  await requireActor(); z.string().uuid().parse(id); const version = await getDb().documentVersion.findUnique({ where: { id } }); if (!version) throw new AppError("نسخه سند پیدا نشد.", 404);
  if (!["WORKFLOW", "DOCUMENT"].includes(version.storageArea)) throw new AppError("محل نگهداری سند معتبر نیست.", 500);
  const storedId = version.storageArea === "WORKFLOW" ? version.legacyFileId! : version.id;
  z.string().uuid().parse(storedId);
  const filename = path.join(root(version.storageArea), `${storedId}.bin`); try { if ((await stat(filename)).size !== version.size) throw new Error(); } catch { throw new AppError("فایل روی دیسک موجود یا کامل نیست.", 404); }
  if (preview && !previewKind(version.mimeType)) throw new AppError("این فرمت پیش‌نمایش ندارد؛ فایل را دانلود کنید.", 415);
  let mime = version.mimeType, size = version.size, converted: Buffer | undefined;
  if (preview && mime === "image/tiff") { try { const { default: sharp } = await import("sharp"); converted = await sharp(filename, { page: 0, limitInputPixels: 40000000 }).resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).png().toBuffer(); size = converted.length; mime = "image/png"; } catch { throw new AppError("ساخت پیش‌نمایش تصویر ممکن نشد؛ نسخه اصلی را دانلود کنید.", 422); } }
  let range; try { range = byteRange(request.headers.get("range"), size); } catch { return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } }); }
  const start = range?.start ?? 0, end = range?.end ?? size - 1;
  const outputName = converted ? version.name.replace(/\.tiff?$/i, ".png") : version.name;
  const headers = { "Content-Type": mime, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}), "Content-Disposition": `${preview ? "inline" : "attachment"}; filename*=UTF-8''${attachmentName(outputName)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": preview ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'" : "sandbox", "X-Frame-Options": "SAMEORIGIN", "Cache-Control": "private, no-store" };
  return new Response(headOnly ? null : converted ? new Uint8Array(converted.subarray(start, end + 1)) : Readable.toWeb(createReadStream(filename, { start, end })) as ReadableStream, { status: range ? 206 : 200, headers });
}
