import { pickOption } from "./pick-option";
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";

async function login(request: APIRequestContext, username = process.env.SEED_ADMIN_USERNAME!, password = process.env.SEED_ADMIN_PASSWORD!) {
  const response = await request.post("/api/auth/login", { data: { username, password } });
  expect(response.status(), await response.text()).toBe(200);
}
async function created(request: APIRequestContext, collection: string, data: unknown) {
  const response = await request.post(`/api/catalog/${collection}`, { data });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

test("@db CAT-07: anonymous rejection, read access and catalog write permissions", async ({ request, playwright, baseURL }) => {
  expect((await request.get("/api/catalog")).status()).toBe(401);
  expect((await request.post("/api/catalog/categories", { data: {} })).status()).toBe(401);
  const technician = await playwright.request.newContext({ baseURL });
  const manager = await playwright.request.newContext({ baseURL });
  try {
    await login(technician, "technician", process.env.SEED_DEMO_PASSWORD!);
    expect((await technician.get("/api/catalog")).status()).toBe(200);
    expect((await technician.post("/api/catalog/categories", { data: {} })).status()).toBe(403);
    expect((await technician.post("/api/catalog/import/preview", { data: { source: "project" } })).status()).toBe(403);
    await login(manager, "manager", process.env.SEED_DEMO_PASSWORD!);
    expect((await (await manager.get("/api/catalog")).json()).canManage).toBe(true);
  } finally { await technician.dispose(); await manager.dispose(); }
});

test("@db CAT-01..06/09: catalog UI, alternatives, immutable and concurrent LOM versions", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  const request = page.request, suffix = randomUUID().slice(0, 8);
  await login(request);
  await page.goto("/catalog");
  await expect(page.getByRole("heading", { name: "کاتالوگ و LOM", exact: true })).toBeVisible();
  const logo = page.getByRole("link", { name: "HPDS ATLAS", exact: true });
  const openMenu = page.getByRole("button", { name: "باز کردن منو", exact: true });
  if (await openMenu.isVisible()) await openMenu.click();
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute("href", "/");
  if (await page.getByRole("button", { name: "بستن منو", exact: true }).isVisible()) await page.getByRole("button", { name: "بستن منو", exact: true }).click();
  await page.getByRole("button", { name: "دسته‌های قطعه", exact: true }).click();
  await page.getByRole("button", { name: "افزودن دسته", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "افزودن دسته قطعه" });
  await dialog.getByLabel("نام", { exact: true }).fill(`QA CPU ${suffix}`);
  await dialog.getByLabel("باید از قطعات تست‌شده باشد").check();
  await dialog.getByRole("button", { name: "ذخیره", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const overview = await (await request.get("/api/catalog")).json();
  const category = overview.categories.find((c: { name: string }) => c.name === `QA CPU ${suffix}`);
  expect(category.requiresTest).toBe(true);
  const base = { categoryId: category.id, name: "Test CPU", manufacturer: "Intel", description: "", active: true };
  const first = await created(request, "parts", { ...base, partNumber: `cpu-a-${suffix}` });
  const second = await created(request, "parts", { ...base, partNumber: `cpu-b-${suffix}`, alternativeIds: [first.id] });
  expect((await request.post("/api/catalog/parts", { data: { ...base, partNumber: ` CPU-A-${suffix} ` } })).status()).toBe(409);
  const product = await created(request, "products", { partNumber: `PBH-QA-${suffix}`, name: "QA Product", family: "SAB-HB", unitType: "DPE", chassisBrand: "Chenbro", controllerModel: "QA Controller", active: true });
  const row = { categoryId: category.id, partModelId: first.id, quantity: 2, variable: false, optional: false, alternativeIds: [second.id], notes: "Reference CPU" };
  const bom = await created(request, "boms", { productModelId: product.id, expectedLatestVersion: 0, reason: "نسخه مرجع تست", rows: [row] });
  expect(bom.version).toBe(1);
  expect(bom.rows[0].partNumber).toBe(`CPU-A-${suffix.toUpperCase()}`);
  const customer = await created(request, "customers", { name: `مشتری QA ${suffix}`, code: `QA-${suffix}`, active: true });
  const next = { productModelId: product.id, expectedLatestVersion: 1, derivedFromId: bom.id, customerId: customer.id, reason: "سفارشی مشتری تست", rows: [{ ...row, quantity: 4 }] };
  const concurrent = await Promise.all([request.post("/api/catalog/boms", { data: next }), request.post("/api/catalog/boms", { data: next })]);
  expect(concurrent.map(r => r.status()).sort()).toEqual([201, 409]);
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect();
  try {
    expect((await sql.query('SELECT "rows" FROM "BomVersion" WHERE id=$1', [bom.id])).rows[0].rows[0].quantity).toBe(2);
    for (const query of ['UPDATE "BomVersion" SET reason=\'tamper\' WHERE id=$1', 'DELETE FROM "BomVersion" WHERE id=$1']) await expect(sql.query(query, [bom.id])).rejects.toThrow(/immutable/);
    await expect(sql.query('TRUNCATE "BomVersion" CASCADE')).rejects.toThrow(/immutable/);
    const audit = await sql.query('SELECT "actorId" FROM "AuditEvent" WHERE entity=\'ProductModel\' AND "entityId"=$1', [product.id]);
    expect(audit.rows.length).toBeGreaterThan(0); expect(audit.rows.every(r => r.actorId)).toBe(true);
  } finally { await sql.end(); }
  await page.reload();
  await page.getByRole("button", { name: "نسخه‌های LOM", exact: true }).click();
  await pickOption(page.getByLabel("مدل محصول", { exact: true }), product.id);
  await pickOption(page.getByLabel("نسخه محفوظ LOM", { exact: true }), bom.id);
  await expect(page.getByRole("heading", { name: `${product.partNumber} — نسخه ۱`, exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("catalog-bom.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("@db CAT-08: Excel preview, correction, atomic import and idempotency", async ({ request }) => {
  test.setTimeout(120000);
  await login(request);
  const counts = async () => {
    const data = await (await request.get("/api/catalog")).json();
    return [data.products.length, data.parts.length, data.boms.length];
  };
  const before = await counts();
  const response = await request.post("/api/catalog/import/preview", { data: { source: "project" } });
  expect(response.status(), await response.text()).toBe(200);
  const report = await response.json();
  expect(report.plan.products).toHaveLength(26);
  expect(report.issues.some((i: { severity: string }) => i.severity === "error")).toBe(true);
  expect(await counts()).toEqual(before);
  expect((await request.post("/api/catalog/import/commit", { data: report.plan })).status()).toBe(400);
  expect(await counts()).toEqual(before);
  const suffix = randomUUID();
  for (const row of report.plan.rows) {
    // Explicit operator exclusion for test purposes; never invent missing part numbers.
    if (row.quantity < 0 || !row.variable && (!row.partNumber || !row.name)) row.skip = true;
    row.source += `:${suffix}`;
  }
  const validation = await request.post("/api/catalog/import/validate", { data: report.plan });
  expect(validation.status()).toBe(200);
  const checked = await validation.json();
  expect(checked.issues.filter((i: { severity: string }) => i.severity === "error")).toEqual([]);
  const imported = await request.post("/api/catalog/import/commit", { data: checked.plan });
  expect(imported.status(), await imported.text()).toBe(200);
  const result = await imported.json();
  expect(result.alreadyImported).toBe(false);
  expect(result.summary.withoutBom).toHaveLength(12);
  const after = await counts();
  const repeated = await request.post("/api/catalog/import/commit", { data: checked.plan });
  expect(repeated.status()).toBe(200);
  expect((await repeated.json()).alreadyImported).toBe(true);
  expect(await counts()).toEqual(after);
});
