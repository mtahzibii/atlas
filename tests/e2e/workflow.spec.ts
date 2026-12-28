import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { assemblyFixture, login, parts, post } from "./assembly-fixture";
import { defaultSteps } from "../../src/modules/workflow/policy";
import { fillChecklist } from "./checklist-fixture";
test.beforeEach(() => test.setTimeout(240000));
async function state(request: APIRequestContext, id: string) { const r = await request.get(`/api/workflow/units/${id}`); expect(r.status(), await r.text()).toBe(200); return r.json(); }
async function operate(request: APIRequestContext, id: string, key: string, action: string, extra = {}, expected = 200) { const data = await state(request, id), step = data.runs[0].steps.find((s: { key: string }) => s.key === key); return post(request, `/api/workflow/steps/${step.id}`, { expectedRevision: step.revision, expectedUnitRevision: data.unit.revision, action, reason: "اجرای سناریوی گردش تولید", ...extra }, expected); }
async function uploadStageDocument(request: APIRequestContext, id: string, key: string, name = "workflow.log") {
  const data = await state(request, id), step = data.runs[0].steps.find((s: { key: string }) => s.key === key);
  const r = await request.post(`/api/workflow/steps/${step.id}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": name, "x-file-title": encodeURIComponent("سند مرحله"), "x-step-revision": String(step.revision), "x-unit-revision": String(data.unit.revision) }, data: Buffer.from("Workflow evidence\n") }); expect(r.status(), await r.text()).toBe(201); return r.json();
}
async function orderForm(request: APIRequestContext, id: string) {
  const data = await state(request, id), r = await request.post(`/api/production/orders/${data.unit.orderId}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": "workflow-order.pdf" }, data: Buffer.from("%PDF-1.7\nM6 order\n") }); expect(r.status(), await r.text()).toBe(201);
}
async function installParts(request: APIRequestContext, f: Awaited<ReturnType<typeof assemblyFixture>>) {
  const id = f.units[0].id, current = await parts(request, id);
  await post(request, `/api/assembly/units/${id}/install`, { expectedRevision: current.unit.revision, entries: [{ rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial: `WF-${f.tag}-1` }, { rowKey: "bom-0", slot: 1, partModelId: f.part.id, serial: `WF-${f.tag}-2` }, { rowKey: "bom-1", slot: 0, partModelId: f.cable.id, serial: "" }, { rowKey: "bom-1", slot: 1, partModelId: f.cable.id, serial: "" }] });
}
async function firstTwo(executor: APIRequestContext, reviewer: APIRequestContext, f: Awaited<ReturnType<typeof assemblyFixture>>) {
  const id = f.units[0].id; await orderForm(executor, id); await installParts(executor, f);
  expect((await state(executor,id)).runs[0].steps[0]).toMatchObject({status:"APPROVED",completionMode:"DIRECT"});
  await operate(executor,id,"PARTS","START"); await operate(executor,id,"PARTS","SUBMIT"); await operate(reviewer,id,"PARTS","APPROVE");
}

test("@db M6: authentication, role restrictions, claim races and self approval protection", async ({ request, playwright, baseURL }) => {
  expect((await request.get("/api/workflow/dashboard")).status()).toBe(401); expect((await request.post(`/api/workflow/steps/${randomUUID()}`, { data: {} })).status()).toBe(401);
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id;
  const peer = await playwright.request.newContext({ baseURL });
  try {
    await login(peer, "software", process.env.SEED_DEMO_PASSWORD!); expect((await peer.get("/api/workflow/templates")).status()).toBe(403);
    await operate(peer, id, "ORDER", "START", {}, 403);
    await login(peer, "manager", process.env.SEED_DEMO_PASSWORD!);
    const snapshot = await state(request, id), step = snapshot.runs[0].steps[0], body = { expectedRevision: step.revision, expectedUnitRevision: snapshot.unit.revision, action: "START", reason: "تلاش هم‌زمان برای گرفتن کار" };
    const race = await Promise.all([request, peer].map(r => r.post(`/api/workflow/steps/${step.id}`, { data: body }))); expect(race.map(r => r.status()).sort()).toEqual([200, 409]);
    const owner = race[0].status() === 200 ? request : peer, reviewer = owner === request ? peer : request;
    await orderForm(request, id); await operate(owner, id, "ORDER", "SUBMIT");
    await installParts(owner,f);
    await operate(owner,id,"PARTS","START"); await operate(owner,id,"PARTS","SUBMIT");
    await operate(owner,id,"PARTS","APPROVE",{},400);await operate(reviewer,id,"PARTS","APPROVE");
    const approved = await state(request, id); expect(approved.runs[0].steps[1].performedById).not.toBe(approved.runs[0].steps[1].approvedById);
  } finally { await peer.dispose(); }
});

test("@db M6 FLOW: nine stages, evidence requirements, parallel branch and atomic warehouse completion", async ({ request, playwright, baseURL }) => {
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id, reviewer = await playwright.request.newContext({ baseURL });
  try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!);
    await operate(request, id, "HW_INSTALL", "START", {}, 400);
    await operate(request,id,"ORDER","START"); await operate(request,id,"ORDER","SUBMIT");
    expect((await state(request,id)).runs[0].steps[0]).toMatchObject({status:"APPROVED",completionMode:"DIRECT"});
    await orderForm(request,id);
    await operate(request, id, "PARTS", "START"); await operate(request, id, "PARTS", "SUBMIT", {}, 400); await installParts(request, f); await operate(request, id, "PARTS", "SUBMIT"); await operate(reviewer, id, "PARTS", "APPROVE");
    await operate(request, id, "DOCUMENTS", "START"); // Runs before hardware/software completion.
    await operate(request, id, "FINAL", "START", {}, 400);
    for (const key of ["HW_INSTALL", "HW_CHECK", "SW_INSTALL", "SW_CHECK", "ATP", "DOCUMENTS", "FINAL"]) {
      if (key !== "DOCUMENTS") await operate(request, id, key, "START");
      await operate(request, id, key, "SUBMIT", {}, 400); await uploadStageDocument(request, id, key);
      if (key === "ATP") await operate(request, id, key, "SUBMIT", {}, 400);
      await fillChecklist(request, id, key); await operate(request, id, key, "SUBMIT", key === "ATP" ? { atpExecutor: "کارشناس پشتیبانی HPDS", atpConfirmed: true } : {}); await operate(reviewer, id, key, "APPROVE");
    }
    const finished = await state(request, id); expect(finished.runs[0].steps.every((s: { status: string }) => s.status === "APPROVED")).toBe(true); expect(finished.unit.status).toBe("WAREHOUSE"); expect(finished.unit.partsLockedAt).toBeTruthy(); expect(finished.unit.productionStartedAt).toBeTruthy();
    expect((await (await request.get(`/api/production/orders/${finished.unit.orderId}`)).json()).status).not.toBe("COMPLETED"); // Second fixture unit remains waiting.
    await operate(request, id, "FINAL", "START", {}, 400);
    const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect();
    try {
      await expect(sql.query('UPDATE "WorkflowStep" SET notes=\'tamper\',revision=revision+1 WHERE id=$1', [finished.runs[0].steps[0].id])).rejects.toThrow(/immutable/);
      await expect(sql.query('DELETE FROM "WorkflowEvent" WHERE "stepId"=$1', [finished.runs[0].steps[0].id])).rejects.toThrow(/immutable/);
      await expect(sql.query('UPDATE "WorkflowTemplate" SET reason=\'tamper\' WHERE id=$1', [finished.runs[0].templateId])).rejects.toThrow(/immutable/);
    } finally { await sql.end(); }
  } finally { await reviewer.dispose(); }
});

test("@db M6: stale submitted evidence, retry files, paused units and append-only attempts", async ({ request, playwright, baseURL }) => {
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id, reviewer = await playwright.request.newContext({ baseURL });
  try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); await firstTwo(request, reviewer, f);
    await operate(request, id, "HW_INSTALL", "START"); const firstFile = await uploadStageDocument(request, id, "HW_INSTALL"); await fillChecklist(request, id, "HW_INSTALL"); await operate(request, id, "HW_INSTALL", "SUBMIT", { notes: "نتیجه تلاش نخست" });
    const installed = await parts(request, id), component = installed.components.find((c: { physicalPartId: string | null }) => c.physicalPartId);
    await post(request, `/api/assembly/components/${component.id}`, { expectedRevision: installed.unit.revision, action: "REPLACE", partModelId: f.part.id, serial: `REPLACED-${f.tag}`, reasonCode: "FAILURE", reason: "تعویض پیش از تأیید بررسی" }, 200);
    // The pending replacement has not changed the installed evidence yet.
    const queued=await parts(request,id);
    const change=queued.changes.find((row:{status:string})=>row.status==="PENDING");
    expect(change).toBeDefined();
    await post(reviewer,"/api/assembly/changes/"+change.id,{expectedRevision:queued.unit.revision,decision:"APPROVE",note:"تأیید تعویض قطعه"},200);
    await operate(reviewer, id, "HW_INSTALL", "APPROVE", {}, 409); await operate(reviewer, id, "HW_INSTALL", "REJECT", { reason: "تغییر قطعه؛ بررسی دوباره لازم است" });
    await operate(request, id, "HW_INSTALL", "START"); await operate(request, id, "HW_INSTALL", "SUBMIT", {}, 400);
    const retried = await state(request, id), step = retried.runs[0].steps.find((s: { key: string }) => s.key === "HW_INSTALL"); expect(step.attempt).toBe(2); expect(step.files[0].attempt).toBe(1); expect(step.events.some((e: { action: string }) => e.action === "REJECT")).toBe(true);
    const downloaded = await request.get(`/api/workflow/files/${firstFile.id}`); expect(await downloaded.body()).toEqual(Buffer.from("Workflow evidence\n")); expect(downloaded.headers()["content-disposition"]).toContain("attachment");
    await post(reviewer, `/api/production/units/${id}/actions`, { expectedRevision: retried.unit.revision, action: "PAUSE", reason: "توقف تولید در تست" }, 200);
    await operate(request, id, "HW_INSTALL", "SAVE", { notes: "نباید ذخیره شود" }, 400);
    const paused = await state(reviewer, id); await post(reviewer, `/api/production/units/${id}/actions`, { expectedRevision: paused.unit.revision, action: "RESUME", reason: "ازسرگیری تولید در تست" }, 200);
    await uploadStageDocument(request, id, "HW_INSTALL", "retry.log"); await fillChecklist(request, id, "HW_INSTALL"); await operate(request, id, "HW_INSTALL", "SUBMIT"); await operate(reviewer, id, "HW_INSTALL", "APPROVE");
  } finally { await reviewer.dispose(); }
});

test("@db M6: immutable template versions, explicit application and historical runs", async ({ request, playwright, baseURL }) => {
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id, before = await state(request, id);
  const scopeKey = `MODEL:${f.bom.productModelId}`, steps = defaultSteps.map(s => ({ ...s, title: s.key === "FINAL" ? "کنترل نهایی مدل سفارشی" : s.title }));
  const template = await post(request, "/api/workflow/templates", { scopeKey, expectedLatestVersion: 0, reason: "قالب اختصاصی مدل", steps });
  expect((await state(request, id)).runs[0].templateId).toBe(before.runs[0].templateId);
  expect((await request.post("/api/workflow/templates", { data: { scopeKey, expectedLatestVersion: 0, reason: "انتشار با نسخه قدیمی", steps } })).status()).toBe(409);
  const manager = await playwright.request.newContext({ baseURL }); try {
    await login(manager, "manager", process.env.SEED_DEMO_PASSWORD!); expect((await manager.get("/api/workflow/templates")).status()).toBe(403);
    await post(manager, `/api/workflow/units/${id}/template`, { expectedUnitRevision: before.unit.revision, templateId: template.id, reason: "اعمال صریح قالب جدید توسط مدیر" });
    const after = await state(request, id); expect(after.runs).toHaveLength(2); expect(after.runs[0].templateId).toBe(template.id); expect(after.runs[1].templateId).toBe(before.runs[0].templateId);
    await operate(request, id, "ORDER", "START"); await operate(manager, id, "ORDER", "RESET", { reason: "تغییر انجام‌دهنده مرحله ناتمام توسط مدیر" }); await operate(manager, id, "ORDER", "START");
    const recovered = await state(request, id); expect(recovered.runs[0].steps[0].attempt).toBe(2); expect(recovered.runs[0].steps[0].events.some((e: { action: string }) => e.action === "RESET")).toBe(true);
    const old = before.runs[0].steps[0]; expect((await request.post(`/api/workflow/steps/${old.id}`, { data: { expectedRevision: old.revision, expectedUnitRevision: recovered.unit.revision, action: "START", reason: "تلاش تغییر گردش بایگانی" } })).status()).toBe(409);
  } finally { await manager.dispose(); }
});

test("@db M8.1 UI: dashboard statistics and direct completion unlock the next stage",async({page},testInfo)=>{
  await login(page.request);const f=await assemblyFixture(page.request),id=f.units[0].id;await orderForm(page.request,id);
  await page.goto("/");await expect(page.getByRole("heading",{name:"داشبورد",exact:true})).toBeVisible();await expect(page.getByRole("heading",{name:"آمار تولید به تفکیک نوع محصول",exact:true})).toBeVisible();
  await expect(page.getByRole("heading",{name:"پنج دستگاه اخیر تولیدشده",exact:true})).toBeVisible();
  await expect(page.getByRole("link",{name:"مشاهده تمام دستگاه‌ها",exact:true})).toHaveAttribute("href","/units");
  await expect(page.getByRole("link",{name:"مشاهده تمام قطعات تست‌شده",exact:true})).toHaveAttribute("href","/tested-parts");
  await page.goto("/units/"+id+"?tab=steps");const data=await state(page.request,id),first=data.runs[0].steps[0],card=page.locator("#stage-"+first.id);
  await card.locator("summary").first().click();
  await expect(card.getByRole("link",{name:/دریافت فرم سفارش تولید/})).toBeVisible();
  await expect(card.getByText("انجام شده",{exact:true})).toBeVisible();
  await expect(card.locator('input[type="file"]')).toHaveCount(0);
  const saved=await state(page.request,id);expect(saved.runs[0].steps[0].completionMode).toBe("DIRECT");expect(saved.runs[0].steps[0].approvedById).toBe(null);
  const second=page.locator("#stage-"+saved.runs[0].steps[1].id);await second.locator("summary").first().click();await expect(second.getByRole("button",{name:"شروع مرحله",exact:true})).toHaveCount(0);await expect(second.getByRole("link",{name:"ثبت سریال قطعات",exact:true})).toHaveAttribute("href","/units/"+id+"?tab=parts&entry=serial");
  await expect(card.getByText("اسناد مشترک و نسخه‌های سند",{exact:true})).toHaveCount(0);await page.screenshot({path:testInfo.outputPath("direct-stage.png"),fullPage:true});
});
