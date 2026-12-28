import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
import { assemblyFixture, login, parts, post } from "./assembly-fixture";
import { fillChecklist } from "./checklist-fixture";
test.beforeEach(() => test.setTimeout(240000));
async function wf(request: APIRequestContext, id: string) { return (await request.get(`/api/workflow/units/${id}`)).json(); }
async function act(request: APIRequestContext, id: string, key: string, action: string, expected = 200) { const data = await wf(request, id), step = data.runs[0].steps.find((s: { key: string }) => s.key === key); return post(request, `/api/workflow/steps/${step.id}`, { expectedRevision: step.revision, expectedUnitRevision: data.unit.revision, action, reason: "بررسی چک‌لیست در سناریوی تست" }, expected); }
async function prepare(request: APIRequestContext, reviewer: APIRequestContext) {
  const f = await assemblyFixture(request), id = f.units[0].id;
  const sections = [{ id: "s", title: "بررسی نصب", items: [{ id: "check", text: "بررسی نصب قطعات", kind: "CHECK" }, { id: "ip", text: "بررسی آدرس شبکه", kind: "VALUE", valueType: "IP", valueLabel: "IP بررسی‌شده", referenceKey: "BIOS" }, { id: "chassis", text: "کنترل ویژه شاسی Chenbro", kind: "CHECK", condition: { chassisBrands: ["Chenbro"] } }] }];
  const templateBody = { code: "HW_INSTALL", scopeKey: `MODEL:${f.bom.productModelId}`, title: "چک‌لیست آزمایش M7", sections, expectedLatestVersion: 0, reason: "قالب ویژه مدل تست" };
  const template = await post(request, "/api/checklists/templates", templateBody);
  let state = await wf(request, id); await post(reviewer, `/api/workflow/units/${id}/template`, { expectedUnitRevision: state.unit.revision, reason: "اتصال قالب جدید چک‌لیست به گردش" }); state = await wf(request, id);
  const form = await request.post(`/api/production/orders/${state.unit.orderId}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": "order.pdf" }, data: Buffer.from("%PDF-1.7\nM7\n") }); expect(form.status()).toBe(201);
  const p = await parts(request, id); await post(request, `/api/assembly/units/${id}/install`, { expectedRevision: p.unit.revision, entries: [{ rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial: `M7-${f.tag}-1` }, { rowKey: "bom-0", slot: 1, partModelId: f.part.id, serial: `M7-${f.tag}-2` }, { rowKey: "bom-1", slot: 0, partModelId: f.cable.id, serial: "" }, { rowKey: "bom-1", slot: 1, partModelId: f.cable.id, serial: "" }] });
  await post(request, "/api/checklists/references", { partModelId: f.part.id, expectedLatestVersion: 0, reason: "مرجع تست", values: [{ key: "BIOS", label: "مرجع آزمایش", value: "1.0" }] });
  await act(request,id,"ORDER","START"); await act(request,id,"ORDER","SUBMIT");
  expect((await wf(request,id)).runs[0].steps[0]).toMatchObject({status:"APPROVED",completionMode:"DIRECT"});
  await act(request,id,"PARTS","START"); await act(request,id,"PARTS","SUBMIT"); await act(reviewer,id,"PARTS","APPROVE");
  await act(request, id, "HW_INSTALL", "START"); state = await wf(request, id); const step = state.runs[0].steps.find((s: { key: string }) => s.key === "HW_INSTALL");
  const checklist = () => request.get(`/api/checklists/steps/${step.id}`).then(r => r.json());
  return { f, id, step, checklist, template, templateBody };
}
test("@db M7: checklist gate, scoped versions, automatic NA, immutable documents and real PDF", async ({ request, playwright, baseURL }) => {
  expect((await request.get("/api/checklists/documents")).status()).toBe(401); await login(request);
  const reviewer = await playwright.request.newContext({ baseURL }); try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); expect((await reviewer.get("/api/checklists/options")).status()).toBe(403);
    const p = await prepare(request, reviewer); await act(request, p.id, "HW_INSTALL", "SUBMIT", 400);
    const original = await p.checklist(), instance = original.binding.instances[0]; expect(instance.answers.find((a: { itemId: string }) => a.itemId === "chassis")).toMatchObject({ state: "NA", automatic: true }); expect(instance.context.references[0].values[0].value).toBe("1.0");
    await post(request, "/api/checklists/references", { partModelId: p.f.part.id, expectedLatestVersion: 1, reason: "مرجع تازه", values: [{ key: "BIOS", label: "مرجع آزمایش", value: "2.0" }] });
    await post(request, "/api/checklists/templates", { ...p.templateBody, expectedLatestVersion: 1, title: "قالب نسخه دوم" }); expect((await p.checklist()).binding.template.id).toBe(p.template.id);
    const forbidden = await reviewer.post(`/api/checklists/instances/${instance.id}`, { data: { expectedRevision: 0, expectedStepRevision: original.stepRevision, expectedUnitRevision: original.unitRevision, answers: [], reason: "ویرایش توسط فرد دیگر" } }); expect(forbidden.status()).toBe(403);
    await fillChecklist(request, p.id, "HW_INSTALL"); await act(request, p.id, "HW_INSTALL", "SUBMIT"); await act(reviewer, p.id, "HW_INSTALL", "APPROVE");
    const done = await p.checklist(), doc = done.binding.instances[0].documents[0]; expect(doc.version).toBe(2); expect(doc.content.approver.id).not.toBe(doc.content.performer.id); expect(doc.content.context.references[0].values[0].value).toBe("1.0");
    const html = await reviewer.get(`/api/checklists/documents/${doc.id}/print`); expect(html.status(), await html.text()).toBe(200); expect(await html.text()).toContain(p.f.units[0].identifier); expect(html.headers()["content-security-policy"]).toContain("default-src 'none'");
    const exported = await reviewer.get(`/api/checklists/documents/${doc.id}/pdf`); expect(exported.status(), exported.status() !== 200 ? await exported.text() : "PDF").toBe(200); expect((await exported.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect(); try { await expect(sql.query('UPDATE "ChecklistDocument" SET content=\'{}\'::jsonb WHERE id=$1', [doc.id])).rejects.toThrow(/immutable/); await expect(sql.query('UPDATE "ChecklistInstance" SET answers=\'[]\'::jsonb,revision=revision+1 WHERE id=$1', [instance.id])).rejects.toThrow(/immutable/); } finally { await sql.end(); }
  } finally { await reviewer.dispose(); }
});
test("@db M7: checklist saves race, context refresh and old attempt protection", async ({ request, playwright, baseURL }) => {
  await login(request); const reviewer = await playwright.request.newContext({ baseURL }); try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); const p = await prepare(request, reviewer), data = await p.checklist(), instance = data.binding.instances[0];
    const body = { expectedRevision: instance.revision, expectedStepRevision: data.stepRevision, expectedUnitRevision: data.unitRevision, answers: instance.answers, reason: "ذخیره همزمان فرم" };
    const race = await Promise.all([1, 2].map(() => request.post(`/api/checklists/instances/${instance.id}`, { data: body }))); expect(race.map(r => r.status()).sort()).toEqual([200, 409]);
    const state = await wf(request, p.id); expect((await request.patch(`/api/production/units/${p.id}`, { data: { expectedRevision: state.unit.revision, ipmiIp: "192.0.2.99", internalIp: "", notes: "", reason: "تغییر IP در زمان تکمیل فرم" } })).status()).toBe(200);
    const changed = await p.checklist(); expect((await request.post(`/api/checklists/instances/${instance.id}`, { data: { ...body, expectedRevision: changed.binding.instances[0].revision, expectedStepRevision: changed.stepRevision, expectedUnitRevision: changed.unitRevision } })).status()).toBe(409);
    await post(request, `/api/checklists/instances/${instance.id}`, { action: "REFRESH", expectedRevision: changed.binding.instances[0].revision, expectedStepRevision: changed.stepRevision, expectedUnitRevision: changed.unitRevision, reason: "بازخوانی برای بررسی IP تازه" }, 200);
    expect((await p.checklist()).binding.instances[0].context.header.ipmiIp).toBe("192.0.2.99"); await fillChecklist(request, p.id, "HW_INSTALL"); await act(request, p.id, "HW_INSTALL", "SUBMIT"); await act(reviewer, p.id, "HW_INSTALL", "REJECT"); await act(request, p.id, "HW_INSTALL", "START");
    const retried = await p.checklist(); expect(retried.binding.instances).toHaveLength(2); expect(retried.binding.instances[0].attempt).toBe(2); // A correction starts from the submitted answers, in a distinct editable attempt.
    const [current, original] = retried.binding.instances;
    expect(current.id).not.toBe(instance.id);
    expect(original.id).toBe(instance.id);
    for(const attempt of [current,original])expect(attempt.answers.find((a:{itemId:string})=>a.itemId==="check").state).toBe("DONE");
    expect((await request.post(`/api/checklists/instances/${instance.id}`, { data: { ...body, expectedStepRevision: retried.stepRevision, expectedUnitRevision: retried.unitRevision } })).status()).toBe(403);
  } finally { await reviewer.dispose(); }
});
test("@db M7 UI: electronic fields, dirty form protection, submission and signed print version", async ({ page, playwright, baseURL }, testInfo) => {
  await login(page.request); const reviewer = await playwright.request.newContext({ baseURL }); try {
    await login(reviewer, "manager", process.env.SEED_DEMO_PASSWORD!); const p = await prepare(page.request, reviewer); await page.goto(`/units/${p.id}?tab=steps`); const card = page.locator(`#stage-${p.step.id}`);
    await card.locator("summary").first().click(); await expect(card.getByLabel("IP بررسی‌شده", { exact: true })).toHaveCount(0);
    const help = card.getByLabel("راهنمای بررسی آدرس شبکه", { exact: true });
    await help.hover();
    await expect(page.getByRole("tooltip")).toContainText("مرجع آزمایش: 1.0");
    const notNeeded = card.getByLabel("عدم نیاز بررسی نصب قطعات", { exact: true });
    await notNeeded.check();
    await expect(card.getByLabel("یادداشت بررسی نصب قطعات")).toBeVisible();
    await notNeeded.uncheck();
    await expect(card.getByLabel("یادداشت بررسی نصب قطعات")).toHaveCount(0);
    await card.getByRole("button", { name: "ذخیره چک‌لیست", exact: true }).click();
    await expect(card.getByRole("status").filter({ hasText: "مورد هنوز بررسی نشده است" })).toBeVisible();
    await card.getByLabel("تکمیل بررسی نصب قطعات", { exact: true }).check(); await card.getByLabel("تکمیل بررسی آدرس شبکه", { exact: true }).check(); await card.getByLabel("IP بررسی‌شده", { exact: true }).fill("192.0.2.10");
    await expect(card.getByRole("button", { name: "ارسال برای تأیید", exact: true })).toBeDisabled(); await card.getByRole("button", { name: "ذخیره چک‌لیست", exact: true }).click(); await expect(card.getByRole("button", { name: "ارسال برای تأیید", exact: true })).toBeEnabled(); await card.getByRole("button", { name: "ارسال برای تأیید", exact: true }).click();
    await card.getByText("بررسی چک‌لیست ارسالی", { exact: true }).click();
    await expect(card.getByRole("link", { name: "چاپ", exact: true })).toBeVisible(); await expect(card.getByText("سند ۱ · فاقد تأیید نهایی", { exact: true })).toBeVisible();
    const completed = await p.checklist(), savedDocument = completed.binding.instances[0].documents[0];
    expect(savedDocument.content.approver).toBeNull();
    await expect(card.getByRole("button",{name:"تأیید مرحله",exact:true})).toHaveCount(0);
    await act(reviewer,p.id,"HW_INSTALL","APPROVE");
    expect((await p.checklist()).binding.instances[0].documents[0].content.approver.name).toBeTruthy();
    expect((await wf(page.request, p.id)).runs[0].steps.find((s: { id: string }) => s.id === p.step.id)).toMatchObject({ status: "APPROVED", completionMode: "REVIEW", approvedById: expect.any(String) });
    await page.screenshot({ path: testInfo.outputPath("m7-checklist.png"), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await reviewer.dispose(); }
});
