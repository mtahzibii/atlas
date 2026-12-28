import { pickOption } from "./pick-option";
import { randomUUID, createHash } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { assemblyFixture } from "./assembly-fixture";
import ExcelJS from "exceljs";
import pg from "pg";
import { currentJalaliDate } from "../../src/modules/tested-parts/policy";
async function login(request: APIRequestContext, username = process.env.SEED_ADMIN_USERNAME!, password = process.env.SEED_ADMIN_PASSWORD!) {
  const response = await request.post("/api/auth/login", { data: { username, password } }); expect(response.status(), await response.text()).toBe(200);
}
async function model(request: APIRequestContext, suffix: string) {
  const response = await request.post("/api/catalog/categories", { data: { name: `TST Category ${suffix}`, serialPolicy: "REQUIRED", requiresTest: true, active: true } }); expect(response.status()).toBe(201);
  const category = await response.json();
  const partResponse = await request.post("/api/catalog/parts", { data: { categoryId: category.id, name: "Tested CPU", partNumber: `TST-CPU-${suffix}`, active: true } }); expect(partResponse.status()).toBe(201);
  return { category, part: await partResponse.json() };
}
test("@db TST: anonymous rejection and separate registration/status permissions", async ({ request, page }) => {
  for (const path of ["", "/options", "/export", `/files/${randomUUID()}`]) expect((await request.get(`/api/tested-parts${path}`)).status()).toBe(401);
  expect((await request.post("/api/tested-parts/batches", { data: {} })).status()).toBe(401);
  await login(request, "software", process.env.SEED_DEMO_PASSWORD!);
  const options = await (await request.get("/api/tested-parts/options")).json(); expect(options.canManage).toBe(false); expect(options.canStatus).toBe(false);
  const valid = { partModelId: randomUUID(), testedAt: currentJalaliDate(), parts: [{ serial: "NO-WRITE", result: "PASS" }] };
  expect((await request.post("/api/tested-parts/batches", { data: valid })).status()).toBe(403);
  await login(request, "manager", process.env.SEED_DEMO_PASSWORD!);
  const manager = await (await request.get("/api/tested-parts/options")).json(); expect(manager.canStatus).toBe(true); expect(manager.canManage).toBe(true);
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const fixture = await model(request, suffix);
  const registered = await request.post("/api/tested-parts/batches", { data: { ...valid, partModelId: fixture.part.id, parts: [{ serial: `MANAGER-${suffix}`, result: "PASS" }] } });
  expect(registered.status(), await registered.text()).toBe(201);
  const part = (await registered.json()).parts[0];
  expect((await request.post(`/api/tested-parts/parts/${part.id}/files`, { headers: { "content-type": "application/octet-stream", "x-file-name": "manager.log" }, data: Buffer.from("manager test log") })).status()).toBe(201);
  const corrected = await request.patch(`/api/tested-parts/${part.id}`, { data: { expectedRevision: 0, serial: `MANAGER-${suffix}-FIX`, reason: "اصلاح سریال توسط مدیر تولید" } });
  expect(corrected.status(), await corrected.text()).toBe(200);
  expect((await request.patch(`/api/tested-parts/${part.id}`, { data: { expectedRevision: 1, status: "QUARANTINE", reason: "بررسی مدیر تولید" } })).status()).toBe(200);
  await login(page.request, "software", process.env.SEED_DEMO_PASSWORD!);
  await page.goto("/tested-parts");
  await expect(page.getByRole("button", { name: "ثبت قطعه تست‌شده", exact: true })).toBeDisabled();
  await expect(page.getByRole("note").filter({ hasText: "حساب شما دسترسی مشاهده دارد" })).toBeVisible();
  await login(page.request, "manager", process.env.SEED_DEMO_PASSWORD!);
  // A failed list request must not hide a successfully loaded registration permission.
  await page.route(url => url.pathname === "/api/tested-parts", route => route.fulfill({ status: 500, json: { error: "آزمون خطای فهرست" } }));
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "دریافت فهرست قطعات انجام نشد" })).toBeVisible();
  await page.getByRole("button", { name: "ثبت قطعه تست‌شده", exact: true }).click();
  await expect(page.getByRole("heading", { name: "ثبت قطعه تست‌شده", exact: true })).toBeVisible();
});
test("@db TST-01..08: batch scanner UI, logs, filters, correction and Excel", async ({ page, playwright, baseURL }, testInfo) => {
  test.setTimeout(150000); const suffix = randomUUID().slice(0, 8).toUpperCase();
  const admin = await playwright.request.newContext({ baseURL });
  try {
    await login(admin); const fixture = await model(admin, suffix);
    await login(page.request, "hardware", process.env.SEED_DEMO_PASSWORD!); await page.goto("/tested-parts");
    await page.getByRole("button", { name: "ثبت قطعه تست‌شده", exact: true }).click();
    await pickOption(page.getByLabel("قطعه", { exact: true }), fixture.category.id);
    await expect(page.getByLabel("جستجوی مدل یا پارت‌نامبر")).toHaveCount(0);
    await pickOption(page.getByLabel("مدل قطعه", { exact: true }), fixture.part.id);
    await page.getByLabel("تعداد قطعات").fill("3");
    const serials = [`SCAN-${suffix}-001`, `SCAN-${suffix}-002`, `SCAN-${suffix}-003`];
    await page.getByLabel("سریال ردیف 1", { exact: true }).fill(serials[0]); await page.getByLabel("سریال ردیف 1", { exact: true }).press("Enter");
    await expect(page.getByLabel("سریال ردیف 2", { exact: true })).toBeFocused();
    await page.getByLabel("سریال ردیف 2", { exact: true }).fill(serials[0].toLowerCase());
    await expect(page.getByText("تکراری در همین گروه", { exact: true })).toBeVisible();
    await page.getByLabel("سریال ردیف 2", { exact: true }).fill(serials[1]); await page.getByLabel("سریال ردیف 2", { exact: true }).press("Enter");
    await expect(page.getByLabel("سریال ردیف 3", { exact: true })).toBeFocused(); await page.getByLabel("سریال ردیف 3", { exact: true }).fill(serials[2]);
    await pickOption(page.getByLabel("نتیجه ردیف 3", { exact: true }), "FAIL");
    const groupLog = Buffer.from("group burn-in passed\n"), partLog = Buffer.from("individual smart test passed\n");
    await expect(page.getByLabel("لاگ قطعه تست‌شده", { exact: true })).toHaveCount(0);
    await page.getByLabel("آیا لاگ تجمیعی وجود دارد؟", { exact: true }).check();
    await page.getByLabel("لاگ قطعه تست‌شده", { exact: true }).setInputFiles({ name: "batch.log", mimeType: "text/plain", buffer: groupLog });
    await page.getByLabel("لاگ ردیف 1", { exact: true }).setInputFiles({ name: "individual.log", mimeType: "text/plain", buffer: partLog });
    await page.getByRole("button", { name: "ثبت نهایی گروه", exact: true }).click();
    await expect(page.getByText(/گروه TST-.*با ۳ قطعه ثبت شد/)).toBeVisible();
    const list = await (await page.request.get(`/api/tested-parts?q=${suffix}`)).json(); expect(list.total).toBe(3);
    const first = list.items.find((p: { serial: string }) => p.serial === serials[0]);
    expect(list.items.find((p: { serial: string }) => p.serial === serials[2]).status).toBe("DEFECTIVE");
    const detail = await (await page.request.get(`/api/tested-parts/${first.id}`)).json(); expect(detail.batch.files).toHaveLength(1); expect(detail.files).toHaveLength(1);
    expect(detail.batch.files[0].sha256).toBe(createHash("sha256").update(groupLog).digest("hex"));
    const download = await page.request.get(`/api/tested-parts/files/${detail.files[0].id}`); expect(download.status()).toBe(200); expect(await download.body()).toEqual(partLog); expect(download.headers()["content-disposition"]).toContain("attachment"); expect(download.headers()["x-content-type-options"]).toBe("nosniff");
    await page.goto(`/tested-parts?part=${first.id}`);
    await page.getByText("اصلاح با ثبت سابقه",{exact:true}).click();
    await pickOption(page.getByLabel("نوع تغییر"), "serial");
    let releaseRefresh = () => {}, refreshStarted = () => {};
    const refreshGate = new Promise<void>(resolve => { releaseRefresh = resolve; });
    const refreshPending = new Promise<void>(resolve => { refreshStarted = resolve; });
    const holdRefresh = async (route: import("@playwright/test").Route) => { refreshStarted(); await refreshGate; await route.continue(); };
    await page.route(/\/api\/tested-parts\?/, holdRefresh);
    try {
      await page.getByLabel("سریال اصلاح‌شده").fill(`${serials[0]}-FIX`); await page.getByLabel("دلیل تغییر", { exact: true }).fill("اصلاح اشتباه اسکن اولیه");
      const serialSaved = page.waitForResponse(r => r.url().endsWith(`/api/tested-parts/${first.id}`) && r.request().method() === "PATCH");
      await page.getByRole("button", { name: "ثبت تغییر", exact: true }).click();
      const serialResponse = await serialSaved;
      expect(serialResponse.request().postDataJSON().serial).toBe(`${serials[0]}-FIX`);
      expect(serialResponse.status(), await serialResponse.text()).toBe(200);
      await expect(page.getByRole("heading", { name: `${serials[0]}-FIX`, exact: true })).toBeVisible();
      await refreshPending;
      // The updated heading is visible while the previous save still refreshes the list.
      await expect(page.getByLabel("نوع تغییر")).toBeDisabled();
      await expect(page.getByLabel("دلیل تغییر", { exact: true })).toBeDisabled();
      await expect(page.getByLabel("انتخاب لاگ‌ها", { exact: true })).toHaveCount(0);
    } finally { releaseRefresh(); }
    await expect(page.getByRole("button", { name: "ثبت تغییر", exact: true })).toBeEnabled();
    await expect(page.getByLabel("دلیل تغییر", { exact: true })).toHaveValue("");
    await page.unroute(/\/api\/tested-parts\?/, holdRefresh);
    await pickOption(page.getByLabel("نوع تغییر"), "status"); await pickOption(page.getByLabel("وضعیت جدید"), "QUARANTINE"); await page.getByLabel("دلیل تغییر", { exact: true }).fill("بررسی دوباره سلامت قطعه");
    const statusSaved = page.waitForResponse(r => r.url().endsWith(`/api/tested-parts/${first.id}`) && r.request().method() === "PATCH");
    await page.getByRole("button", { name: "ثبت تغییر", exact: true }).click();
    const statusResponse = await statusSaved; expect(statusResponse.status(), await statusResponse.text()).toBe(200);
    await page.getByText("تاریخچه قطعه",{exact:true}).click();
    await expect(page.getByText("بررسی دوباره سلامت قطعه", { exact: true })).toBeVisible();
    const filtered = await (await page.request.get(`/api/tested-parts?q=${suffix}&status=QUARANTINE`)).json(); expect(filtered.total).toBe(1);
    const exported = await page.request.get(`/api/tested-parts/export?q=${suffix}`); expect(exported.status()).toBe(200);
    const book = new ExcelJS.Workbook(); await book.xlsx.load(await exported.body() as unknown as Parameters<typeof book.xlsx.load>[0]); expect(book.worksheets[0].rowCount).toBe(7); expect(book.worksheets[0].views[0].rightToLeft).toBe(true);
    const history = await (await page.request.get(`/api/tested-parts/${first.id}`)).json(); expect(history.events.length).toBe(3);
    await page.screenshot({ path: testInfo.outputPath("tested-part-history.png"), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await admin.dispose(); }
});
test("@db TST-05/06/08: atomic duplicate race, stale writes and installed serial guard", async ({ request }) => {
  test.setTimeout(120000); await login(request); const suffix = randomUUID().slice(0, 8).toUpperCase(); const fixture = await model(request, suffix);
  const input = { partModelId: fixture.part.id, testedAt: currentJalaliDate(), parts: [{ serial: `RACE-${suffix}`, result: "PASS" }] };
  const responses = await Promise.all([request.post("/api/tested-parts/batches", { data: input }), request.post("/api/tested-parts/batches", { data: input })]); expect(responses.map(r => r.status()).sort()).toEqual([201, 409]);
  const batch = await responses.find(r => r.status() === 201)!.json(), part = batch.parts[0];
  const stale = await Promise.all([request.patch(`/api/tested-parts/${part.id}`, { data: { expectedRevision: 0, status: "QUARANTINE", reason: "بررسی نخست" } }), request.patch(`/api/tested-parts/${part.id}`, { data: { expectedRevision: 0, status: "DEFECTIVE", reason: "بررسی دوم" } })]); expect(stale.map(r => r.status()).sort()).toEqual([200, 409]);
  const installation = await assemblyFixture(request, fixture.part);
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect();
  try {
    // Simulate a future production installation, never a user-facing manual status transition.
    await sql.query('UPDATE "TestedPart" SET status=\'INSTALLED\', "everInstalled"=true, "installedUnitId"=$2, "installedUnitLabel"=\'QA-UNIT\' WHERE id=$1', [part.id, installation.units[0].id]);
    expect((await request.patch(`/api/tested-parts/${part.id}`, { data: { expectedRevision: 1, serial: `CHANGED-${suffix}`, reason: "تلاش پس از نصب" } })).status()).toBe(400);
    await expect(sql.query('UPDATE "TestedPart" SET serial=\'TAMPER\' WHERE id=$1', [part.id])).rejects.toThrow(/Installed serial/);
    await expect(sql.query('UPDATE "TestedPart" SET "everInstalled"=false WHERE id=$1', [part.id])).rejects.toThrow(/cannot be cleared/);
    await expect(sql.query('DELETE FROM "TestedPartEvent" WHERE "partId"=$1', [part.id])).rejects.toThrow(/immutable/);
  } finally { await sql.end(); }
  const duplicate = await request.post("/api/tested-parts/serials/check", { data: { serials: [input.parts[0].serial.toLowerCase()] } }); expect((await duplicate.json()).matches[0].existing.installedUnitLabel).toBe("QA-UNIT");
});
