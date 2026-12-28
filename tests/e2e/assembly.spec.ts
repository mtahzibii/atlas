import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { currentJalaliDate } from "../../src/modules/tested-parts/policy";
import { assemblyFixture, login, parts, post } from "./assembly-fixture";
test.beforeEach(() => { test.setTimeout(150000); });

test("@db M5: authentication, separate operator and manager permissions", async ({ request }) => {
  expect((await request.get(`/api/assembly/units/${randomUUID()}`)).status()).toBe(401);
  expect((await request.post(`/api/assembly/units/${randomUUID()}/install`, { data: {} })).status()).toBe(401);
  await login(request); const f = await assemblyFixture(request), id = f.units[0].id;
  await login(request, "software", process.env.SEED_DEMO_PASSWORD!); const read = await parts(request, id); expect(read.canManage).toBe(true); expect(read.canDirect).toBe(false); expect(read.canApprove).toBe(false);
  expect((await request.post(`/api/assembly/units/${id}/install`, { data: { expectedRevision: read.unit.revision, managerApproval:true, entries: [{ rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial: `DENIED-${f.tag}` }] } })).status()).toBe(403);
  await login(request, "technician", process.env.SEED_DEMO_PASSWORD!); const operator = await parts(request, id); expect(operator.canManage).toBe(true); expect(operator.canApprove).toBe(true); expect(operator.canDirect).toBe(false);
  const manualPartNumber = `MANUAL-${f.tag}`;
  const extraKey = `extra-${randomUUID()}`;
  const draft = { expectedRevision: operator.unit.revision, rows: [
    { ...operator.plan.rows[0], quantity: 3 },
    { ...operator.plan.rows[0], key: extraKey, quantity: 1, variable: true, partModelId: null, alternativeIds: [], manualPartNumber },
  ], reason: "افزایش رم با تأیید مدیر" };
  expect((await request.post(`/api/assembly/units/${id}/plan`, { data: { ...draft, approve: true } })).status()).toBe(403);
  const change = await post(request, `/api/assembly/units/${id}/plan`, draft); const pending = await parts(request, id); expect(pending.plan.version).toBe(0); expect(pending.plan.rows[0].quantity).toBe(2);
  expect(pending.models.some((model: { partNumber: string }) => model.partNumber === manualPartNumber)).toBe(false);
  expect((await request.post(`/api/assembly/changes/${change.id}`, { data: { expectedRevision: pending.unit.revision, decision: "APPROVE", note: "تأیید غیرمجاز" } })).status()).toBe(403);
  await login(request, "manager", process.env.SEED_DEMO_PASSWORD!); await post(request, `/api/assembly/changes/${change.id}`, { expectedRevision: pending.unit.revision, decision: "APPROVE", note: "تأیید افزایش رم سفارش" }, 200);
  const approved = await parts(request, id); expect(approved.plan.version).toBe(1); expect(approved.plan.rows[0].quantity).toBe(3);
  const manualModel = approved.models.find((model: { partNumber: string }) => model.partNumber === manualPartNumber);
  expect(manualModel).toBeDefined();
  expect(approved.plan.rows.map((row: { key: string }) => row.key)).toEqual(["bom-0", extraKey]);
  expect(approved.plan.rows[1]).toMatchObject({ partModelId: manualModel.id, partNumber: manualPartNumber });
  expect((await (await request.get(`/api/production/units/${id}`)).json()).bomVersion.rows[0].quantity).toBe(2);
  await post(request, `/api/assembly/units/${id}/plan`, { expectedRevision: approved.unit.revision, rows: [], reason: "حذف همه ردیف‌های لیست سفارشی", approve: true });
  expect((await parts(request, id)).plan.rows).toEqual([]);
});

test("@db M5 PART-01..05: real scanner UI, test warning, anonymous counts and serial history", async ({ page }, testInfo) => {
  await login(page.request, "manager", process.env.SEED_DEMO_PASSWORD!); const f = await assemblyFixture(page.request), id = f.units[0].id;
  const serial = `M5-SCAN-${f.tag}`;
  await post(page.request, "/api/tested-parts/batches", { partModelId: f.part.id, testedAt: currentJalaliDate(), parts: [{ serial, result: "PASS" }] });
  const unit=await (await page.request.get(`/api/production/units/${id}`)).json();
  expect((await page.request.post(`/api/production/orders/${unit.orderId}/files`,{headers:{"content-type":"application/octet-stream","x-file-name":"order.pdf"},data:Buffer.from("%PDF-1.7\nOrder\n")})).status()).toBe(201);
  const received=await (await page.request.get(`/api/workflow/units/${id}`)).json(); expect(received.runs[0].steps[0]).toMatchObject({key:"ORDER",status:"APPROVED",completionMode:"DIRECT"});
  await page.goto(`/units/${id}?tab=parts&entry=serial`);
  await expect(page.getByRole("button",{name:"ارسال برای تأیید",exact:true})).toBeDisabled();
  await expect(page.getByText(/جایگاه هنوز مدل یا سریال الزامی ندارد/)).toBeVisible();
  await page.getByLabel("سریال ردیف 1 جایگاه 1", { exact: true }).fill(serial); await page.getByLabel("سریال ردیف 1 جایگاه 1", { exact: true }).press("Enter");
  await expect(page.getByLabel("سریال ردیف 1 جایگاه 2", { exact: true })).toBeFocused();
  await expect(page.getByText("تست شده", { exact: true })).toBeVisible();
  await page.getByLabel("سریال ردیف 1 جایگاه 2", { exact: true }).fill(serial.toLowerCase());
  await expect(page.getByText("سریال تکراری وجود دارد.", { exact: true })).toBeVisible();
  await page.getByLabel("سریال ردیف 1 جایگاه 2", { exact: true }).fill(`UNTESTED-${f.tag}`);
  await expect(page.getByText("تست نشده",{exact:true})).toBeVisible();
  await page.getByRole("button", { name: "ارسال برای تأیید", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "در انتظار تأیید تغییرات قطعات" })).toBeVisible();
  await expect(page.getByRole("heading",{name:"قطعات نصب‌شده",exact:true})).toHaveCount(0);
  const workflow=await (await page.request.get(`/api/workflow/units/${id}`)).json();expect(workflow.runs[0].steps.find((s:{key:string})=>s.key==="PARTS").status).toBe("PENDING_APPROVAL");
  const saved = await parts(page.request, id); expect(saved.complete).toBe(true); expect(saved.components).toHaveLength(4); expect(saved.components.filter((c: { physicalPartId: string | null }) => !c.physicalPartId)).toHaveLength(2);
  await page.getByRole("link",{name:"فهرست قطعات"}).click();
  await page.getByRole("link", { name: serial, exact: true }).click(); await expect(page.getByRole("heading", { name: "سوابق نصب و رویدادهای قطعه", exact: true })).toBeVisible(); await expect(page.getByText("قبول", { exact: false })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("m5-serial-history.png"), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("@db M5: concurrent serial ownership, rollback, health and late test registration", async ({ request }) => {
  await login(request); const f = await assemblyFixture(request), [a, b] = f.units, serial = `RACE-M5-${f.tag}`;
  const entry = { rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial };
  const race = await Promise.all([a, b].map(u => request.post(`/api/assembly/units/${u.id}/install`, { data: { expectedRevision: 0, entries: [entry] } }))); expect(race.map(r => r.status()).sort()).toEqual([201, 409]);
  const owner = race[0].status() === 201 ? a : b, other = owner === a ? b : a;
  const check = await post(request, `/api/assembly/units/${other.id}/check`, { entries: [entry] }, 200); expect(check.matches[0].location.identifier).toBe(owner.identifier);
  expect((await request.post(`/api/assembly/units/${other.id}/install`, { data: { expectedRevision: 0, entries: [{ ...entry, serial: `ROLLBACK-${f.tag}` }, { ...entry, slot: 1 }] } })).status()).toBe(409);
  expect((await parts(request, other.id)).components).toHaveLength(0);
  expect((await request.get(`/api/assembly/history?serial=ROLLBACK-${f.tag}`)).status()).toBe(404);
  const late = await post(request, "/api/tested-parts/batches", { partModelId: f.part.id, testedAt: currentJalaliDate(), parts: [{ serial, result: "PASS" }] }); expect(late.parts[0].installedUnitId).toBe(owner.id); expect(late.parts[0].status).toBe("INSTALLED"); expect(late.parts[0].everInstalled).toBe(true);
  const bad = `BAD-M5-${f.tag}`; await post(request, "/api/tested-parts/batches", { partModelId: f.part.id, testedAt: currentJalaliDate(), parts: [{ serial: bad, result: "FAIL" }] });
  expect((await request.post(`/api/assembly/units/${other.id}/install`, { data: { expectedRevision: 0, entries: [{ ...entry, serial: bad }] } })).status()).toBe(400);
});

test("@db M5 PART-07..10: immutable history, replacement after warehouse, return and reuse", async ({ request }) => {
  await login(request); const f = await assemblyFixture(request), [a, b] = f.units, serial = `OLD-${f.tag}`, replacement = `NEW-${f.tag}`;
  const entry = { rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial };
  await post(request, `/api/assembly/units/${a.id}/install`, { expectedRevision: 0, entries: [entry] });
  let data = await parts(request, a.id); const component = data.components[0];
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect();
  try {
    // Simulate the M6 warehouse transition in this isolated fixture; no public M5 API bypass.
    await sql.query('UPDATE "ProductionUnit" SET status=\'WAREHOUSE\' WHERE id=$1', [a.id]);
    const warehouse = await parts(request, a.id); expect(warehouse.unit.partsLockedAt).toBeTruthy();
    await expect(sql.query('UPDATE "ProductionUnit" SET "partsLockedAt"=NULL WHERE id=$1', [a.id])).rejects.toThrow(/immutable/);
    await expect(sql.query('UPDATE "UnitComponent" SET slot=1 WHERE id=$1', [component.id])).rejects.toThrow(/immutable/);
    await expect(sql.query('DELETE FROM "PartIdentityEvent" WHERE "identityId"=$1', [component.physicalPartId])).rejects.toThrow(/immutable/);
    await expect(sql.query('UPDATE "PartIdentity" SET status=\'FREE\' WHERE id=$1', [component.physicalPartId])).rejects.toThrow(/must match/);
    const change = { expectedRevision: data.unit.revision, action: "CORRECT", partModelId: f.part.id, serial: replacement, reasonCode: "SCAN_CORRECTION", reason: "اصلاح پس از انبار", disposition: "FREE" };
    expect((await request.post(`/api/assembly/components/${component.id}`, { data: change })).status()).toBe(400);
    // The replacement is atomic even when installing a forbidden new serial fails.
    const bad = `FAILED-${f.tag}`; await post(request, "/api/tested-parts/batches", { partModelId: f.part.id, testedAt: currentJalaliDate(), parts: [{ serial: bad, result: "FAIL" }] });
    expect((await request.post(`/api/assembly/components/${component.id}`, { data: { ...change, action: "REPLACE", serial: bad } })).status()).toBe(400);
    expect((await parts(request, a.id)).components[0].removedAt).toBeNull();
    await post(request, `/api/assembly/components/${component.id}`, { ...change, action: "REPLACE", reasonCode: "FAILURE", reason: "تعویض قطعه پس از کنترل سلامت" }, 200);
    await post(request, `/api/assembly/units/${b.id}/install`, { expectedRevision: 0, entries: [entry] });
    const history = await (await request.get(`/api/assembly/history?serial=${serial}`)).json(); expect(history.installations).toHaveLength(2); expect(history.installations[0].replacedBy.physicalPart.serial).toBe(replacement); expect(history.installations.filter((i: { removedAt: string | null }) => !i.removedAt)).toHaveLength(1);
    // ProductionUnit_state requires a return timestamp; preserve the original warehouse lock.
    await sql.query('UPDATE "ProductionUnit" SET status=\'RETURNED\', "returnedAt"=NOW() WHERE id=$1', [a.id]); data = await parts(request, a.id); expect(data.unit.partsLockedAt).toBe(warehouse.unit.partsLockedAt);
    expect((await request.post(`/api/assembly/units/${a.id}/install`, { data: { expectedRevision: data.unit.revision, entries: [{ ...entry, slot: 1, serial: `EXTRA-${f.tag}` }] } })).status()).toBe(400);
  } finally { await sql.end(); }
});

test("@db M5: correction retains history and removed parts require disposition before reuse", async ({ request }) => {
  await login(request); const f = await assemblyFixture(request), [a, b] = f.units;
  const entry = { rowKey: "bom-0", slot: 0, partModelId: f.part.id, serial: `TYPO-${f.tag}` };
  await post(request, `/api/assembly/units/${a.id}/install`, { expectedRevision: 0, entries: [entry] });
  let data = await parts(request, a.id); const original = data.components[0];
  await post(request, `/api/assembly/components/${original.id}`, { expectedRevision: data.unit.revision, action: "CORRECT", partModelId: f.part.id, serial: `FIXED-${f.tag}`, reasonCode: "SCAN_CORRECTION", reason: "اصلاح اشتباه اسکن اولیه" }, 200);
  data = await parts(request, a.id); expect(data.components).toHaveLength(2); expect(data.components.find((c: { id: string }) => c.id === original.id).removedAt).toBeTruthy();
  expect((await request.post(`/api/assembly/units/${b.id}/install`, { data: { expectedRevision: 0, entries: [entry] } })).status()).toBe(400);
  const old = await (await request.get(`/api/assembly/history?serial=${entry.serial}`)).json(); expect(old.status).toBe("REMOVED");
  await post(request, `/api/assembly/disposition/${old.id}`, { status: "QUARANTINE", reason: "بررسی سلامت قطعه خارج‌شده" }, 200);
  expect((await request.post(`/api/assembly/units/${b.id}/install`, { data: { expectedRevision: 0, entries: [entry] } })).status()).toBe(400);
  await post(request, `/api/assembly/disposition/${old.id}`, { status: "FREE", reason: "سلامت قطعه بررسی و تأیید شد" }, 200);
  await post(request, `/api/assembly/units/${b.id}/install`, { expectedRevision: 0, entries: [entry] });
  expect((await request.post(`/api/assembly/disposition/${old.id}`, { data: { status: "FREE", reason: "تلاش هنگام نصب فعال" } })).status()).toBe(400);
  const current = data.components.find((c: { removedAt: string | null }) => !c.removedAt);
  expect((await request.post(`/api/assembly/components/${current.id}`, { data: { expectedRevision: 0, action: "REMOVE", reasonCode: "FAILURE", reason: "درخواست با نسخه قدیمی" } })).status()).toBe(409);
});
