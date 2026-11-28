import { AppError } from "@/lib/http";
import { metadataLimit } from "./upload-frame";
const headersByField: Record<string, string> = { name: "x-file-name", title: "x-file-title", description: "x-file-description", reason: "x-change-reason", documentVersion: "x-document-version", stepRevision: "x-step-revision", unitRevision: "x-unit-revision" };
// Legacy M6 raw uploads remain unchanged when the framing header is absent.
export async function readUploadMetadata(request: Request) {
  const sizeHeader = request.headers.get("x-file-metadata-bytes"); if (sizeHeader === null) return request;
  const size = Number(sizeHeader); if (!Number.isSafeInteger(size) || size < 2 || size > metadataLimit) throw new AppError("اندازه مشخصات فایل معتبر نیست.");
  const reader = request.body?.getReader(); if (!reader) throw new AppError("مشخصات فایل ارسال نشده است.");
  const prefix = new Uint8Array(size); let offset = 0, remainder: Uint8Array | undefined, prefixReleased = false;
  try {
    while (offset < size) { const r = await reader.read(); if (r.done) throw new AppError("مشخصات فایل ناقص است."); const count = Math.min(size - offset, r.value.length); prefix.set(r.value.subarray(0, count), offset); offset += count; if (count < r.value.length) remainder = r.value.subarray(count); }
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(prefix));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new AppError("مشخصات فایل معتبر نیست.");
    const fields = value as Record<string, unknown>, headers = new Headers(request.headers);
    for (const [key, header] of Object.entries(headersByField)) if (fields[key] !== undefined) { if (typeof fields[key] !== "string" && typeof fields[key] !== "number") throw new AppError("مشخصات فایل معتبر نیست."); headers.set(header, encodeURIComponent(String(fields[key]))); }
    headers.delete("x-file-metadata-bytes");
    const total = request.headers.get("content-length"); if (total !== null) { const length = Number(total); if (!Number.isSafeInteger(length) || length < size) throw new AppError("حجم فایل معتبر نیست."); headers.set("content-length", String(length - size)); }
    // Do not retain a request reader while permission/revision checks run. With
    // HWM=0 no file bytes are pulled until the upload handler actually reads.
    reader.releaseLock(); prefixReleased = true;
    let active: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const release = () => { active?.releaseLock(); active = undefined; };
    const body = new ReadableStream<Uint8Array>({ async pull(controller) { try { if (remainder?.length) { controller.enqueue(remainder); remainder = undefined; return; } active ??= request.body!.getReader(); const r = await active.read(); if (r.done) { release(); controller.close(); } else controller.enqueue(r.value); } catch (e) { release(); controller.error(e); } }, async cancel(cause) { if (active) { try { await active.cancel(cause); } finally { release(); } } else if (!request.body!.locked) await request.body!.cancel(cause); } }, { highWaterMark: 0 });
    return new Request(request.url, { method: request.method, headers, signal: request.signal, body, duplex: "half" } as RequestInit & { duplex: string });
  } catch (e) { if (!prefixReleased) { try { await reader.cancel(); } finally { reader.releaseLock(); } } if (e instanceof AppError) throw e; throw new AppError("مشخصات فایل معتبر نیست."); }
}
