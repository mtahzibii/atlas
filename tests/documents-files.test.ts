import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdir, readFile, writeFile, unlink, readdir, rmdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
const metadata = vi.hoisted(() => new Map<string, { id: string; size: number; mimeType: string; name: string; storageArea: string }>());
vi.mock("@/lib/db", () => ({ getDb: () => ({ documentVersion: { findUnique: async ({ where }: { where: { id: string } }) => metadata.get(where.id) } }) }));
vi.mock("@/modules/auth/service", () => ({ requireActor: async () => ({ id: "editor", permissions: ["documents.manage"] }) }));
vi.mock("@/modules/production/service", async () => { const { AppError } = await import("@/lib/http"); return { productionMutation: async () => { throw new AppError("permission revoked during upload", 403); }, recordEvent: vi.fn() }; });
import { fileResponse, uploadVersion } from "../src/modules/documents/files";
import { frameFile } from "../src/modules/documents/upload-frame";
import { readUploadMetadata } from "../src/modules/documents/read-upload";
const testPort = `unit-${randomUUID()}`, folder = path.resolve(`.cache/e2e-documents-${testPort}`);
beforeAll(async () => { vi.stubEnv("ATLAS_E2E", "1"); vi.stubEnv("ATLAS_E2E_PORT", testPort); await mkdir(folder, { recursive: true }); });
afterAll(async () => { for (const id of metadata.keys()) { try { await unlink(path.join(folder, `${id}.bin`)); } catch {} } await rmdir(folder); vi.unstubAllEnvs(); });
async function store(bytes: Buffer, mimeType: string, name: string) { const id = randomUUID(); metadata.set(id, { id, size: bytes.length, mimeType, name, storageArea: "DOCUMENT" }); await writeFile(path.join(folder, `${id}.bin`), bytes); return id; }
describe("DOC-03/07 actual private file IO", () => {
  it("streams long Persian metadata in the body while preserving exact file bytes and length", async () => {
    const payload = Buffer.from("actual file bytes"), description = "توضیح مستند ".repeat(400), framed = frameFile(new Blob([payload]), { title: "راهنما", description, reason: "اصلاح نسخه" });
    const request = new Request("http://atlas.test/upload", { method: "POST", headers: { "x-file-metadata-bytes": String(framed.bytes), "content-length": String(framed.body.size) }, body: framed.body });
    const parsed = await readUploadMetadata(request); expect(request.body!.locked).toBe(false); expect(parsed.headers.has("x-file-metadata-bytes")).toBe(false); expect(decodeURIComponent(parsed.headers.get("x-file-description")!)).toBe(description); expect(parsed.headers.get("content-length")).toBe(String(payload.length)); expect(Buffer.from(await parsed.arrayBuffer())).toEqual(payload);
  });
  it("rejects malformed metadata before file storage", async () => {
    await expect(readUploadMetadata(new Request("http://atlas.test/upload", { method: "POST", headers: { "x-file-metadata-bytes": "9999999" }, body: "{}" }))).rejects.toMatchObject({ status: 400 });
    await expect(readUploadMetadata(new Request("http://atlas.test/upload", { method: "POST", headers: { "x-file-metadata-bytes": "5" }, body: "{}" }))).rejects.toMatchObject({ status: 400 });
  });
  it("streams unchanged bytes, a bounded range and metadata-only HEAD responses", async () => {
    const bytes = Buffer.from("0123456789"), id = await store(bytes, "application/octet-stream", "data.bin");
    const full = await fileResponse(new Request("http://atlas.test/file"), id); expect(Buffer.from(await full.arrayBuffer())).toEqual(bytes); expect(full.headers.get("content-disposition")).toContain("attachment"); expect(full.headers.get("cache-control")).toContain("no-store");
    const partial = await fileResponse(new Request("http://atlas.test/file", { headers: { range: "bytes=2-5" } }), id); expect(partial.status).toBe(206); expect(await partial.text()).toBe("2345"); expect(partial.headers.get("content-range")).toBe("bytes 2-5/10");
    const head = await fileResponse(new Request("http://atlas.test/file", { method: "HEAD" }), id, false, true); expect(head.body).toBe(null); expect(head.headers.get("content-length")).toBe("10");
    expect((await fileResponse(new Request("http://atlas.test/file", { headers: { range: "bytes=999-" } }), id)).status).toBe(416);
  });
  it("converts a real TIFF preview to PNG while preserving the original file", async () => {
    const tiff = await sharp({ create: { width: 8, height: 4, channels: 3, background: "#51a399" } }).tiff().toBuffer(), id = await store(tiff, "image/tiff", "scan.tiff");
    const preview = await fileResponse(new Request("http://atlas.test/file"), id, true), bytes = Buffer.from(await preview.arrayBuffer()); expect(preview.headers.get("content-type")).toBe("image/png"); expect(preview.headers.get("content-disposition")).toContain("scan.png"); expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); expect(await readFile(path.join(folder, `${id}.bin`))).toEqual(tiff);
  });
  it("refuses inline active/unknown content and detects missing or truncated files", async () => {
    const id = await store(Buffer.from("<script>bad()</script>"), "application/octet-stream", "payload.html"); await expect(fileResponse(new Request("http://atlas.test/file"), id, true)).rejects.toMatchObject({ status: 415 });
    metadata.get(id)!.size++; await expect(fileResponse(new Request("http://atlas.test/file"), id)).rejects.toMatchObject({ status: 404 }); await expect(fileResponse(new Request("http://atlas.test/file"), randomUUID())).rejects.toMatchObject({ status: 404 });
  });
  it("removes both temporary and moved files if authorization fails after streaming", async () => {
    const before = (await readdir(folder)).sort(); const request = new Request("http://atlas.test/upload", { method: "POST", headers: { "content-type": "application/octet-stream", "x-file-name": "sample.log", "x-file-title": "Test document" }, body: "payload" });
    await expect(uploadVersion(request)).rejects.toMatchObject({ status: 403 }); expect((await readdir(folder)).sort()).toEqual(before);
  });
  it("bounds actual streamed bytes without trusting Content-Length", async () => {
    const before = (await readdir(folder)).sort(); vi.stubEnv("ATLAS_MAX_UPLOAD_BYTES", "3"); const request = new Request("http://atlas.test/upload", { method: "POST", headers: { "content-type": "application/octet-stream", "x-file-name": "sample.log", "x-file-title": "Test document" }, body: "too large" });
    await expect(uploadVersion(request)).rejects.toMatchObject({ status: 413 }); expect((await readdir(folder)).sort()).toEqual(before);
  });
});
