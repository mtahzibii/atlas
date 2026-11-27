import { randomUUID, createHash } from "node:crypto";
import { mkdir, open, rename, unlink, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { requireActor } from "@/modules/auth/service";
import { testedMutation } from "./service";
import { attachmentName, logMime, safeLogName } from "./file-policy";

function storageRoot() { return path.resolve(process.env.ATLAS_E2E === "1" ? `.cache/e2e-files-${process.env.ATLAS_E2E_PORT ?? "3100"}` : "storage/test-logs"); }
export async function uploadLog(request: Request, target: "batch" | "part", targetId: string) {
  await requireActor("tested-parts.manage"); z.string().uuid().parse(targetId);
  const limit = Number(process.env.ATLAS_MAX_UPLOAD_BYTES ?? 104857600);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2147483647) throw new AppError("تنظیم محدودیت فایل معتبر نیست.", 500);
  if (Number(request.headers.get("content-length")) > limit) throw new AppError("حجم فایل از محدودیت عملی سرور بیشتر است.", 413);
  let name: string;
  try { name = safeLogName(decodeURIComponent(request.headers.get("x-file-name") ?? "")); } catch (e) { throw new AppError((e as Error).message); }
  const reader = request.body?.getReader(); if (!reader) throw new AppError("فایل خالی است.");
  const root = storageRoot(), id = randomUUID(), temporary = path.join(root, `${id}.upload`), destination = path.join(root, `${id}.bin`);
  await mkdir(root, { recursive: true }); const file = await open(temporary, "wx");
  const hash = createHash("sha256"); let size = 0, head = Buffer.alloc(0), mimeType = "application/octet-stream";
  try {
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.byteLength; if (size > limit) { await reader.cancel(); throw new AppError("حجم فایل از محدودیت عملی سرور بیشتر است.", 413); }
        const bytes = Buffer.from(value); hash.update(bytes);
        if (head.length < 8192) head = Buffer.concat([head, bytes.subarray(0, 8192 - head.length)]);
        // FileHandle.write may write fewer bytes than requested.
        let offset = 0; while (offset < bytes.length) offset += (await file.write(bytes, offset, bytes.length - offset)).bytesWritten;
      }
      if (!size) throw new AppError("فایل خالی است.");
      try { mimeType = logMime(name, head); } catch (e) { throw new AppError((e as Error).message); }
    } finally { await file.close(); reader.releaseLock(); }
    await rename(temporary, destination);
    return await testedMutation("tested-parts.manage", async (tx, actorId) => {
      const exists = target === "batch" ? await tx.testBatch.count({ where: { id: targetId } }) : await tx.testedPart.count({ where: { id: targetId } });
      if (!exists) throw new AppError("گروه یا قطعه پیدا نشد.", 404);
      return tx.testLogFile.create({ data: { id, ...(target === "batch" ? { batchId: targetId } : { partId: targetId }), name, size, mimeType, sha256: hash.digest("hex"), createdById: actorId } });
    });
  } catch (error) {
    await Promise.allSettled([unlink(temporary), unlink(destination)]); throw error;
  }
}
export async function downloadLog(id: string) {
  await requireActor(); z.string().uuid().parse(id);
  const metadata = await getDb().testLogFile.findUnique({ where: { id } });
  if (!metadata) throw new AppError("فایل پیدا نشد.", 404);
  const filename = path.join(storageRoot(), `${id}.bin`);
  try { if ((await stat(filename)).size !== metadata.size) throw new Error(); } catch { throw new AppError("فایل روی دیسک موجود یا کامل نیست.", 404); }
  return new Response(Readable.toWeb(createReadStream(filename)) as ReadableStream, { headers: {
    "Content-Type": metadata.mimeType, "Content-Length": String(metadata.size), "Content-Disposition": `attachment; filename*=UTF-8''${attachmentName(metadata.name)}`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store",
  } });
}
