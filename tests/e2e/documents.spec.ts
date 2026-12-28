import { pickOption } from "./pick-option";
import { expect, test, type APIRequestContext } from "@playwright/test";
import ExcelJS from "exceljs";
import sharp from "sharp";
import { assemblyFixture, login, parts, post } from "./assembly-fixture";
import { persianDigits } from "../../src/lib/date";
test.beforeEach(() => test.setTimeout(240000));
async function workflow(request: APIRequestContext, id: string) { return (await request.get(`/api/workflow/units/${id}`)).json(); }
async function act(request: APIRequestContext, id: string, key: string, action: string, expected = 200) { const state = await workflow(request, id), step = state.runs[0].steps.find((s: { key: string }) => s.key === key); return post(request, `/api/workflow/steps/${step.id}`, { action, expectedRevision: step.revision, expectedUnitRevision: state.unit.revision, reason: "بررسی مستندات M8" }, expected); }
async function upload(request: APIRequestContext, title: string, bytes: Buffer, name = "guide.png", document?: { id: string; version: number }, expected = 201) {
  const r = await request.post(document ? `/api/documents/${document.id}/versions` : "/api/documents", { headers: { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(name), "x-file-title": encodeURIComponent(title), "x-file-description": encodeURIComponent("توضیح سند آزمون"), "x-change-reason": encodeURIComponent("ثبت نسخه برای آزمون M8"), "x-document-version": String(document?.version ?? 0) }, data: bytes }); expect(r.status(), await r.text()).toBe(expected); return r.json();
}
async function readyDocuments(request: APIRequestContext, reviewer: APIRequestContext) {
  const f = await assemblyFixture(request), id = f.units[0].id, state = await workflow(request, id);
  expect((await request.post(`/api/production/orders/${state.unit.orderId}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": "order.pdf" }, data: Buffer.from("%PDF-1.7\nM8\n") })).status()).toBe(201);
  const installed = await parts(request, id); await post(request, `/api/assembly/units/${id}/install`, { expectedRevision: installed.unit.revision, entries: [{ rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial: `M8-${f.tag}-1` }, { rowKey: "bom-0", slot: 1, partModelId: f.part.id, serial: `M8-${f.tag}-2` }, { rowKey: "bom-1", slot: 0, partModelId: f.cable.id, serial: "" }, { rowKey: "bom-1", slot: 1, partModelId: f.cable.id, serial: "" }] });
  expect((await workflow(request,id)).runs[0].steps[0]).toMatchObject({status:"APPROVED",completionMode:"DIRECT"});
  await act(request,id,"PARTS","START"); await act(request,id,"PARTS","SUBMIT"); await act(reviewer,id,"PARTS","APPROVE");
  await act(request, id, "DOCUMENTS", "START"); const current = await workflow(request, id); return { f, id, step: current.runs[0].steps.find((s: { key: string }) => s.key === "DOCUMENTS") };
}

test("@db M8 DOC: authenticated reads, manager library access, safe types, TIFF preview and ranges", async ({ request }) => {
  expect((await request.get("/api/documents")).status()).toBe(401); expect((await request.get("/api/search?q=admin")).status()).toBe(401);
  expect((await request.get("/api/documents/manuals/disk")).status()).toBe(401);
  await login(request, "warehouse", process.env.SEED_DEMO_PASSWORD!); await upload(request, "ممنوع", Buffer.from("text"), "x.log", undefined, 403); expect((await request.get("/api/documents")).status()).toBe(200);
  const manual = await request.get("/api/documents/manuals/disk?revision=0");
  expect(manual.status()).toBe(200);
  expect(manual.headers()["content-disposition"]).toContain("attachment");
  expect(await manual.text()).toMatch(/^# /);
  expect((await request.get("/api/documents/manuals/disk?revision=99999")).status()).toBe(404);
  await login(request, "manager", process.env.SEED_DEMO_PASSWORD!); const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#51a399" } }).png().toBuffer(), v = await upload(request, "تصویر امن M8", bytes);
  const range = await request.get(`/api/documents/versions/${v.id}/download`, { headers: { range: "bytes=0-7" } }); expect(range.status()).toBe(206); expect(await range.body()).toEqual(bytes.subarray(0, 8)); expect(range.headers()["content-range"]).toBe(`bytes 0-7/${bytes.length}`);
  expect((await request.head(`/api/documents/versions/${v.id}/download`)).status()).toBe(200); expect((await request.get(`/api/documents/versions/${v.id}/download`, { headers: { range: "bytes=99999-" } })).status()).toBe(416);
  const preview = await request.get(`/api/documents/versions/${v.id}/preview`); expect(preview.headers()["content-type"]).toContain("image/png"); expect(preview.headers()["content-disposition"]).toContain("inline"); expect(preview.headers()["x-content-type-options"]).toBe("nosniff");
  await upload(request, "تصویر جعلی", Buffer.from("<html>not an image</html>"), "fake.png", undefined, 400);
  const html = await upload(request, "فایل غیرقابل پیش‌نمایش", Buffer.from("<script>alert(1)</script>"), "../../payload.html"); expect(html.name).toBe("payload.html"); expect((await request.get(`/api/documents/versions/${html.id}/preview`)).status()).toBe(415);
  const tiff = await sharp(bytes).tiff().toBuffer(), converted = await upload(request, "تصویر TIFF", tiff, "scan.tiff"), image = await request.get(`/api/documents/versions/${converted.id}/preview`); expect(image.status(), image.status() === 200 ? "image" : await image.text()).toBe(200); expect((await image.body()).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a"); expect(await (await request.get(`/api/documents/versions/${converted.id}/download`)).body()).toEqual(tiff);
});

test("@db M8 DOC-04/05: shared model snapshots, atomic version races and explicit adoption", async ({ request }) => {
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id, doc = await upload(request, `راهنمای مدل ${f.tag}`, Buffer.from("version one"), "guide.log");
  await post(request, "/api/documents/links", { versionId: doc.id, target: "MODEL", targetIds: [f.bom.productModelId], stepKey: "HW_INSTALL", reason: "راهنمای مشترک مدل" });
  let state = await workflow(request, id), step = state.runs[0].steps.find((s: { key: string }) => s.key === "HW_INSTALL"); expect((await (await request.get(`/api/documents/steps/${step.id}`)).json()).links).toHaveLength(0);
  await post(request, `/api/workflow/units/${id}/template`, { expectedUnitRevision: state.unit.revision, reason: "اعمال راهنمای مدل به گردش تازه" }); state = await workflow(request, id); step = state.runs[0].steps.find((s: { key: string }) => s.key === "HW_INSTALL");
  const body = { headers: { "content-type": "application/octet-stream", "x-file-name": "guide-v2.log", "x-file-title": encodeURIComponent("راهنمای تازه"), "x-change-reason": encodeURIComponent("انتشار نسخه تازه"), "x-document-version": "1" }, data: Buffer.from("version two") };
  const race = await Promise.all([1, 2].map(() => request.post(`/api/documents/${doc.documentId}/versions`, body))); expect(race.map(r => r.status()).sort()).toEqual([201, 409]); const v2 = await race.find(r => r.status() === 201)!.json();
  const pinned = await (await request.get(`/api/documents/steps/${step.id}`)).json(); expect(pinned.links[0].versionId).toBe(doc.id);
  await post(request, "/api/documents/links", { versionId: v2.id, target: "MODEL", targetIds: [f.bom.productModelId], stepKey: "HW_INSTALL", reason: "استفاده برای دستگاه‌های بعدی" }); expect((await (await request.get(`/api/documents/steps/${step.id}`)).json()).links[0].versionId).toBe(doc.id);
  state = await workflow(request, id); await post(request, "/api/documents/links", { versionId: v2.id, target: "STEP", targetIds: [step.id], expectedStepRevision: step.revision, expectedUnitRevision: state.unit.revision, reason: "تغییر صریح راهنمای این دستگاه" });
  const adopted = await (await request.get(`/api/documents/steps/${step.id}`)).json(); expect(adopted.links.filter((l: { removal: unknown }) => !l.removal)[0].versionId).toBe(v2.id); expect(adopted.links.some((l: { removal: unknown }) => !!l.removal)).toBe(true);
  const versions = await (await request.get(`/api/documents/${doc.documentId}`)).json(); expect(versions.versions).toHaveLength(2); expect(await (await request.get(`/api/documents/versions/${doc.id}/download`)).text()).toBe("version one");
});

test("@db M8 DOC: execution evidence versions, shared guide exclusion and frozen submitted stage", async ({ request, playwright, baseURL }) => {
  await login(request); const reviewer = await playwright.request.newContext({ baseURL }); try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); const p = await readyDocuments(request, reviewer), guide = await upload(request, "راهنمای بدون نتیجه اجرا", Buffer.from("guide"), "guide.log"); let state = await workflow(request, p.id), step = state.runs[0].steps.find((s: { key: string }) => s.key === "DOCUMENTS");
    await post(request, "/api/documents/links", { versionId: guide.id, target: "STEP", targetIds: [step.id], expectedStepRevision: step.revision, expectedUnitRevision: state.unit.revision, reason: "اتصال راهنما بدون نتیجه اجرا" }); await act(request, p.id, "DOCUMENTS", "SUBMIT", 400);
    state = await workflow(request, p.id); step = state.runs[0].steps.find((s: { key: string }) => s.key === "DOCUMENTS"); const raw = await request.post(`/api/workflow/steps/${step.id}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": "result.log", "x-file-title": encodeURIComponent("نتیجه اجرای مرحله"), "x-file-description": encodeURIComponent("توضیح نتیجه اول"), "x-step-revision": String(step.revision), "x-unit-revision": String(state.unit.revision) }, data: Buffer.from("result v1") }); expect(raw.status(), await raw.text()).toBe(201); const file = await raw.json();
    const v2 = await upload(request, "نتیجه اصلاح‌شده", Buffer.from("result v2"), "result-v2.log", { id: file.id, version: 1 }); state = await workflow(request, p.id); step = state.runs[0].steps.find((s: { key: string }) => s.key === "DOCUMENTS"); await post(request, "/api/documents/links", { versionId: v2.id, target: "STEP", targetIds: [step.id], expectedStepRevision: step.revision, expectedUnitRevision: state.unit.revision, reason: "جایگزینی نسخه نتیجه پیش از ارسال" });
    await act(request, p.id, "DOCUMENTS", "SUBMIT"); const frozen = await (await request.get(`/api/documents/steps/${step.id}`)).json(), evidence = frozen.links.find((l: { purpose: string; removal: unknown }) => l.purpose === "EVIDENCE" && !l.removal); expect(evidence.versionId).toBe(v2.id); expect(frozen.canAttach).toBe(false);
    expect((await request.post(`/api/documents/links/${evidence.id}/remove`, { data: { reason: "نباید حذف شود", expectedStepRevision: frozen.step.revision, expectedUnitRevision: frozen.unit.revision } })).status()).toBe(403);
    await upload(reviewer, "نسخه منتشرشده پس از ارسال", Buffer.from("v3"), "result-v3.log", { id: file.id, version: 2 }); await act(reviewer, p.id, "DOCUMENTS", "APPROVE"); expect(await (await request.get(`/api/workflow/files/${file.id}`)).text()).toBe("result v1"); expect(await (await request.get(`/api/documents/versions/${v2.id}/download`)).text()).toBe("result v2");
  } finally { await reviewer.dispose(); }
});

test("@db M8 SRCH: normalized global lookup, serial destination, advanced filters and Excel", async ({ request, playwright, baseURL }) => {
  await login(request); const reviewer = await playwright.request.newContext({ baseURL }); try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); const p = await readyDocuments(request, reviewer), root = `/api/search/units?productModelId=${p.f.bom.productModelId}`;
    const found = await (await request.get(`/api/search?q=${encodeURIComponent(persianDigits(p.f.units[0].identifier))}`)).json(); expect(found.items.some((i: { kind: string; id: string }) => i.kind === "units" && i.id === p.id)).toBe(true);
    const serial = `M8-${p.f.tag}-1`, serials = await (await request.get(`/api/search?q=${serial}`)).json(); expect(serials.items.some((i: { kind: string; href: string }) => i.kind === "serials" && i.href === `/serials?serial=${serial}`)).toBe(true);
    const names = await (await request.get("/api/search?q=e2e_admin")).json(); expect(names.items.some((i: { kind: string }) => i.kind === "users")).toBe(true); expect(JSON.stringify(names)).not.toContain("passwordHash");
    const filtered = await (await request.get(`${root}&sort=identifier&direction=asc`)).json(); expect(filtered.total).toBe(2); expect(filtered.items[0].identifier < filtered.items[1].identifier).toBe(true); expect((await (await request.get(`${root}&stepKey=DOCUMENTS&hasDocument=yes`)).json()).total).toBe(0); expect((await (await request.get(`${root}&stepKey=ORDER&hasDocument=yes`)).json()).total).toBe(2);
    await act(request, p.id, "HW_INSTALL", "START"); const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()), dated = `${root}&from=${today}T00:00:00.000Z&to=${today}T00:00:00.000Z&status=IN_PRODUCTION`;
    expect((await (await request.get(dated)).json()).total).toBe(1);
    const exported = await request.get(dated.replace("/api/search/units?", "/api/search/units/export?")); expect(exported.status(), exported.status() === 200 ? "xlsx" : await exported.text()).toBe(200); const book = new ExcelJS.Workbook(); await book.xlsx.load(await exported.body() as unknown as Parameters<typeof book.xlsx.load>[0]); expect(book.worksheets[0].rowCount).toBe(2); expect(book.worksheets[0].views[0].rightToLeft).toBe(true);
  } finally { await reviewer.dispose(); }
});

test("@db M8 UI: shared library upload, version preview, model connection and global dialog", async ({ page }, testInfo) => {
  await login(page.request); const f = await assemblyFixture(page.request), errors: string[] = []; page.on("pageerror", e => errors.push(e.message)); const title = `راهنمای رابط ${f.tag}`, image = await sharp({ create: { width: 80, height: 40, channels: 3, background: "#51a399" } }).png().toBuffer();
  await page.goto("/documents"); await page.getByRole("link", { name: "اسناد و فایل‌ها", exact: true }).click(); await page.getByRole("button", { name: "سند مشترک جدید", exact: true }).click(); await page.getByLabel("عنوان سند", { exact: true }).fill(title); await page.getByLabel("فایل سند", { exact: true }).setInputFiles({ name: "ui-guide.png", mimeType: "image/png", buffer: image }); await page.getByLabel("توضیح سند (اختیاری)", { exact: true }).fill("شرح راهنمای مدل در رابط"); await page.getByLabel("دلیل ثبت نسخه", { exact: true }).fill("ثبت سند مشترک برای مدل"); await page.getByRole("button", { name: "ثبت نسخه سند", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: title, exact: true })).toBeVisible(); await page.getByRole("button", { name: "پیش‌نمایش", exact: true }).click(); await expect(page.getByRole("dialog")).toBeVisible(); await expect(page.getByRole("dialog").getByRole("img")).toBeVisible(); await page.getByRole("button", { name: "بستن پیش‌نمایش", exact: true }).click();
  await page.getByText("ارتباط سند با سفارش، دستگاه و مرحله",{exact:true}).click();
  await pickOption(page.getByLabel("مدل‌های دریافت‌کننده راهنما", { exact: true }), f.bom.productModelId); await pickOption(page.getByLabel("مرحله استفاده از راهنمای مدل", { exact: true }), "HW_INSTALL"); await page.getByLabel("دلیل اتصال سند", { exact: true }).fill("اتصال راهنما به مدل تولید"); await page.getByRole("button", { name: "اتصال نسخه انتخاب‌شده به هدف‌ها", exact: true }).click(); await page.getByText("سابقه اتصال‌های این سند", { exact: true }).click(); await expect(page.getByText(`نسخه ۱ · مدل PBH-M5-${f.tag} · HW_INSTALL`, { exact: true })).toBeVisible();
  await page.keyboard.press("Control+k"); const dialog = page.getByRole("dialog"); await expect(dialog).toBeVisible(); await dialog.getByLabel("نام بخش", { exact: true }).fill(f.units[0].identifier); await expect(dialog.getByRole("link", { name: new RegExp(f.units[0].identifier) })).toBeVisible(); await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("m8-documents.png"), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
});
