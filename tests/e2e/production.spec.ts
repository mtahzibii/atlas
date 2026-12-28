import { randomUUID, createHash } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";
async function login(request: APIRequestContext, username = process.env.SEED_ADMIN_USERNAME!, password = process.env.SEED_ADMIN_PASSWORD!) { const r = await request.post("/api/auth/login", { data: { username, password } }); expect(r.status(), await r.text()).toBe(200); }
async function post(request: APIRequestContext, path: string, data: unknown, status = 201) { const response = await request.post(path, { data }); expect(response.status(), await response.text()).toBe(status); return response.json(); }
async function fixture(request: APIRequestContext, tag: string) {
  const category = await post(request, "/api/catalog/categories", { name: `M4 CPU ${tag}`, serialPolicy: "REQUIRED", requiresTest: true, active: true });
  const part = await post(request, "/api/catalog/parts", { categoryId: category.id, name: "CPU", partNumber: `CPU-M4-${tag}`, active: true });
  const customerA = await post(request, "/api/catalog/customers", { name: `M4 Customer A ${tag}`, active: true });
  const customerB = await post(request, "/api/catalog/customers", { name: `M4 Customer B ${tag}`, active: true });
  const dpe = await post(request, "/api/catalog/products", { partNumber: `PBH-M4-${tag}`, name: "M4 DPE", family: "SAB-HB", unitType: "DPE", chassisBrand: "SuperMicro", active: true });
  const dae = await post(request, "/api/catalog/products", { partNumber: `PE-M4-${tag}`, name: "M4 DAE", family: "Enclosure", unitType: "DAE", chassisBrand: "SuperMicro", active: true });
  const rows = [{ categoryId: category.id, partModelId: part.id, quantity: 1, variable: false, optional: false, alternativeIds: [], notes: "" }];
  const dpeBom = await post(request, "/api/catalog/boms", { productModelId: dpe.id, expectedLatestVersion: 0, reason: "نسخه مرجع تست M4", rows });
  const daeBom = await post(request, "/api/catalog/boms", { productModelId: dae.id, expectedLatestVersion: 0, reason: "نسخه مرجع تست M4", rows });
  const options = await (await request.get("/api/production/options")).json();
  return { category, part, customerA, customerB, dpe, dae, dpeBom, daeBom, rows, purpose: options.purposes.find((p: { code: string }) => p.code === "CUSTOMER_ORDER"), preproduction: options.purposes.find((p: { code: string }) => p.code === "PREPRODUCTION") };
}
async function create(request: APIRequestContext, draft: unknown) { const preview = await post(request, "/api/production/preview", draft, 200); return post(request, "/api/production/orders", { order: draft, expectedIdentifiers: preview.units.map((u: { identifier: string }) => u.identifier), confirmIdentifiers: true, acknowledgeGaps: preview.hasGap }); }
async function action(request: APIRequestContext, kind: "orders" | "units", id: string, name: string, extra = {}) { const row = await (await request.get(`/api/production/${kind}/${id}`)).json(); return post(request, `/api/production/${kind}/${id}/actions`, { expectedRevision: row.revision, action: name, reason: "عملیات تست M4", ...extra }, 200); }

test("@db transfer and allocation preserve original order and allow empty orders", async ({request}) => {
  await login(request,"manager",process.env.SEED_DEMO_PASSWORD!);
  const f=await fixture(request,randomUUID().slice(0,8).toUpperCase());
  const draft={purposeId:f.purpose.id,lines:[{productModelId:f.dpe.id,bomVersionId:f.dpeBom.id}]};
  const original=await create(request,{...draft,customerId:f.customerA.id});
  const target=await create(request,{...draft,customerId:f.customerB.id});
  const id=original.units[0].id;
  await action(request,"units",id,"TRANSFER",{customerId:f.customerB.id,targetOrderId:target.id});
  expect((await (await request.get("/api/production/orders/"+original.id)).json()).units).toHaveLength(0);
  expect((await (await request.get("/api/production/orders/"+target.id)).json()).units).toHaveLength(2);
  await action(request,"units",id,"ALLOCATE",{purposeId:f.preproduction.id});
  const unit=await (await request.get("/api/production/units/"+id)).json();
  expect(unit.orderId).toBe(original.id);
  expect(unit.currentOrderId).toBeNull();
  expect(unit.customerId).toBeNull();
  expect(unit.identifier).toBe(original.units[0].identifier);
  expect(unit.events.map((e:{action:string})=>e.action)).toEqual(expect.arrayContaining(["TRANSFER","ALLOCATE"]));
  expect((await (await request.get("/api/production/orders/"+target.id)).json()).units).toHaveLength(1);
});

test("@db M4: read access and production manager/operator permissions", async ({ request }) => {
  for (const route of ["options", "orders", "units", `boms/${randomUUID()}`]) expect((await request.get(`/api/production/${route}`)).status()).toBe(401);
  await login(request, "software", process.env.SEED_DEMO_PASSWORD!);
  const read = await (await request.get("/api/production/options")).json(); expect(read.canManage).toBe(false); expect(read.canControl).toBe(false);
  const valid = { number: "NO-WRITE", customerId: null, purposeId: randomUUID(), lines: [{ productModelId: randomUUID(), bomVersionId: randomUUID(), quantity: 1 }] };
  expect((await request.post("/api/production/preview", { data: valid })).status()).toBe(403);
  await login(request, "manager", process.env.SEED_DEMO_PASSWORD!); const manager = await (await request.get("/api/production/options")).json(); expect(manager.canManage).toBe(true); expect(manager.canControl).toBe(true); expect(manager.canConfigure).toBe(false);
  expect((await request.get("/api/production/identifier-settings")).status()).toBe(403);
  await login(request, "technician", process.env.SEED_DEMO_PASSWORD!); const operator = await (await request.get("/api/production/options")).json(); expect(operator.canManage).toBe(true); expect(operator.canControl).toBe(false);
});

test("@db ORD: customer must be registered with a system code before ordering",async({request})=>{
  await login(request,"manager",process.env.SEED_DEMO_PASSWORD!);const tag=randomUUID().slice(0,8).toUpperCase(),f=await fixture(request,tag),name="مشتری ثبت‌شده "+tag;
  const draft={purposeId:f.purpose.id,customerName:name,lines:[{productModelId:f.dpe.id,bomVersionId:f.dpeBom.id}]};
  expect((await request.post("/api/production/preview",{data:draft})).status()).toBe(400);
  const customer=await post(request,"/api/catalog/customers",{name,abbreviation:"TEST",address:"تهران",activity:"فناوری",code:"IGNORED"});expect(customer.code).toMatch(/^CUST-/);
  const first=await create(request,{...draft,customerId:customer.id});const order=await (await request.get("/api/production/orders/"+first.id)).json();
  const append={...draft,customerId:customer.id,existingOrderId:order.id,expectedOrderRevision:order.revision};await create(request,append);
  const saved=await (await request.get("/api/production/orders/"+order.id)).json();expect(saved.units).toHaveLength(2);expect(new Set(saved.units.map((u:{identifier:string})=>u.identifier)).size).toBe(2);expect(saved.customerId).toBe(customer.id);
});

test("@db ORD/UNIT: manager wizard, same-order DAE, order forms, snapshots and pause/resume", async ({ page }, testInfo) => {
  test.setTimeout(180000); await login(page.request, "manager", process.env.SEED_DEMO_PASSWORD!); const tag = randomUUID().slice(0, 8).toUpperCase(), f = await fixture(page.request, tag);
  await page.goto("/orders"); await page.getByRole("button", { name: "سفارش جدید", exact: true }).click();
  await expect(page.locator(".atlas-order-form").locator("label").filter({hasText:"هدف تولید"})).toHaveCSS("font-size","12px");
  await expect(page.getByLabel("هدف تولید", { exact: true })).toHaveCSS("font-size","13px");
  await expect(page.getByLabel("نام مشتری", { exact: true })).toHaveCount(0);
  await page.getByLabel("هدف تولید", { exact: true }).selectOption(f.purpose.id);
  await page.getByRole("combobox",{name:"نام مشتری",exact:true}).click();await page.getByRole("searchbox",{name:"جستجو در نام مشتری",exact:true}).fill(f.customerA.name);await page.locator('[role="option"][data-value="'+f.customerA.id+'"]').click();
  await page.getByLabel("هدف تولید", { exact: true }).selectOption(f.preproduction.id); await expect(page.getByLabel("نام مشتری", { exact: true })).toHaveCount(0);
  await page.getByLabel("هدف تولید", { exact: true }).selectOption(f.purpose.id); await page.getByRole("combobox",{name:"نام مشتری",exact:true}).click();await page.locator('[role="option"][data-value="'+f.customerA.id+'"]').click();
  await page.getByLabel("نوع محصول", { exact: true }).nth(0).selectOption("SAB-HB");
  await page.getByLabel("مدل محصول", { exact: true }).nth(0).selectOption(f.dpe.id); await page.getByLabel("LOM", { exact: true }).nth(0).selectOption(f.dpeBom.id);
  await expect(page.getByRole("region", { name: "لیست قطعات مدل انتخاب‌شده" }).nth(0)).toContainText(f.part.partNumber);
  for(const index of [1,2]){await page.getByRole("button",{name:"افزودن دستگاه",exact:true}).click();await page.getByLabel("نوع محصول",{exact:true}).nth(index).selectOption("Enclosure");await page.getByLabel("مدل محصول",{exact:true}).nth(index).selectOption(f.dae.id);await page.getByLabel("LOM",{exact:true}).nth(index).selectOption(f.daeBom.id);await page.getByLabel("والد DAE دستگاه "+(index+1),{exact:true}).selectOption("line:0:0");}
  await page.getByRole("button", { name: "انتخاب تاریخ تحویل مورد انتظار", exact: true }).click(); await expect(page.getByRole("dialog")).toBeVisible(); await page.getByRole("button", { name: "امروز", exact: true }).click(); await expect(page.getByRole("dialog")).not.toBeVisible();
  const file = Buffer.from("%PDF-1.7\nM4 order form\n"); await page.getByLabel("فرم سفارش تولید", { exact: true }).setInputFiles({ name: "order.pdf", mimeType: "application/pdf", buffer: file });
  await page.getByRole("button", { name: "مرحله بعد", exact: true }).click(); await expect(page.getByLabel("مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "پیش‌نمایش سفارش", exact: true })).toBeVisible();
  await expect(page.getByText(f.customerA.name, { exact: true })).toBeVisible();
  await expect(page.getByText("order.pdf", { exact: false })).toBeVisible(); await expect(page.getByRole("link",{name:"مشاهده",exact:true})).toBeVisible();
  const identifiers = (await page.locator("[data-device-identifier]").allTextContents()).map(s => s.trim()); expect(identifiers).toHaveLength(3);
  const sequence = identifiers.map(s => Number(s.split("-").at(-1))); expect(sequence).toEqual([sequence[0], sequence[0] + 1, sequence[0] + 2]);
  expect((await (await page.request.get(`/api/production/orders?q=${identifiers[0]}`)).json()).total).toBe(0);
  await page.getByLabel("مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم", { exact: true }).check(); const gap = page.getByLabel("هشدار فاصله در شماره‌ها را بررسی و تأیید کردم", { exact: true }); if (await gap.count()) await gap.check();
  const createdResponse = page.waitForResponse(r => new URL(r.url()).pathname === "/api/production/orders" && r.request().method() === "POST");
  await page.getByRole("button", { name: "ثبت نهایی سفارش", exact: true }).click();
  const response = await createdResponse; expect(response.status(), await response.text()).toBe(201);
  const created = await response.json(); expect(created.id).toEqual(expect.any(String));
  await expect(page.getByRole("status").filter({ hasText: "با شناسه مستقل ثبت شدند" })).toBeVisible();
  const listingResponse = await page.request.get(`/api/production/orders?q=${encodeURIComponent(identifiers[0])}`); expect(listingResponse.status()).toBe(200);
  const listing = await listingResponse.json(); expect(listing.items.map((item: { id: string }) => item.id)).toContain(created.id);
  const orderId = created.id; const order = await (await page.request.get(`/api/production/orders/${orderId}`)).json(); expect(order.units.map((u: { identifier: string }) => u.identifier)).toEqual(identifiers); expect(order.files).toHaveLength(1);
  await page.goto(`/orders/${orderId}`);
  const history=page.locator("details").filter({has:page.locator("summary").filter({hasText:"تاریخچه سفارش و دستگاه‌ها"})});
  await expect(history.locator("summary")).toBeVisible();
  await expect(history).toHaveJSProperty("open",false);
  await expect(history.locator("ol")).not.toBeVisible();
  await history.locator("summary").click();
  await expect(history).toHaveJSProperty("open",true);
  await expect(history.locator("ol")).toBeVisible();
  await history.locator("summary").click();
  await expect(history).toHaveJSProperty("open",false);
  const download = await page.request.get(`/api/production/files/${order.files[0].id}`); expect(await download.body()).toEqual(file); expect(order.files[0].sha256).toBe(createHash("sha256").update(file).digest("hex"));
  const dpe = order.units.find((u: { unitType: string }) => u.unitType === "DPE");
  await page.goto(`/units/${dpe.id}`); await expect(page.getByRole("heading", { name: dpe.identifier, exact: true })).toBeVisible(); await expect(page.getByRole("link", { name: /^E[12] · EN-/ })).toHaveCount(2);
  await page.getByLabel("IPMI IP", { exact: true }).fill("192.0.2.10"); await page.getByLabel("IP داخلی", { exact: true }).fill("2001:db8::10"); await expect(page.getByLabel("دلیل ویرایش مشخصات", { exact: true })).toHaveCount(0);
  const changed = page.waitForResponse(r => r.url().endsWith(`/api/production/units/${dpe.id}`) && r.request().method() === "PATCH"); await page.getByRole("button", { name: "ذخیره مشخصات دستگاه", exact: true }).click(); expect((await changed).status()).toBe(200);
  await page.getByRole("button", { name: "مستندات و تاریخچه", exact: true }).click(); await expect(page.getByText("ویرایش مشخصات دستگاه", { exact: true })).toBeVisible();
  await post(page.request, "/api/catalog/boms", { productModelId: f.dpe.id, expectedLatestVersion: 1, derivedFromId: f.dpeBom.id, reason: "نسخه جدید پس از تولید دستگاه", rows: [{ ...f.rows[0], quantity: 4 }] });
  const original = await (await page.request.get(`/api/production/units/${dpe.id}`)).json(); expect(original.bomVersion.id).toBe(f.dpeBom.id); expect(original.bomVersion.rows[0].quantity).toBe(1);
  await action(page.request, "units", dpe.id, "START"); const started = await (await page.request.get(`/api/production/units/${dpe.id}`)).json(); expect(started.productionStartedAt).toBeTruthy();
  await action(page.request, "orders", orderId, "PAUSE"); const paused = await (await page.request.get(`/api/production/orders/${orderId}`)).json(); expect(paused.status).toBe("PAUSED"); expect(paused.units.every((u: { status: string }) => u.status === "PAUSED")).toBe(true);
  await action(page.request, "orders", orderId, "RESUME"); expect((await (await page.request.get(`/api/production/orders/${orderId}`)).json()).status).toBe("IN_PRODUCTION");
  await page.reload(); await page.getByRole("button", { name: "قطعات", exact: true }).click(); await expect(page.getByRole("heading", { name: "ثبت سریال قطعات", exact: true })).toBeVisible(); await page.screenshot({ path: testInfo.outputPath("production-unit-bom.png"), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("@db UNIT-02: concurrent confirmations, immutable identity, counter gaps and cancellation", async ({ request, playwright, baseURL }) => {
  test.setTimeout(150000); await login(request, "manager", process.env.SEED_DEMO_PASSWORD!); const tag = randomUUID().slice(0, 8).toUpperCase(), f = await fixture(request, tag);
  const draft = { number: `M4-RACE-${tag}-A`, customerId: f.customerA.id, purposeId: f.purpose.id, lines: [{ productModelId: f.dpe.id, bomVersionId: f.dpeBom.id, quantity: 1 }] };
  const p = await post(request, "/api/production/preview", draft, 200), identifiers = p.units.map((u: { identifier: string }) => u.identifier);
  const input = (order: unknown) => ({ order, expectedIdentifiers: identifiers, confirmIdentifiers: true, acknowledgeGaps: p.hasGap });
  const race = await Promise.all([request.post("/api/production/orders", { data: input(draft) }), request.post("/api/production/orders", { data: input({ ...draft, number: `M4-RACE-${tag}-B` }) })]); expect(race.map(r => r.status()).sort()).toEqual([201, 409]);
  const first = await race.find(r => r.status() === 201)!.json(); const unitId = first.units[0].id;
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect(); const admin = await playwright.request.newContext({ baseURL });
  try {
    await expect(sql.query('UPDATE "ProductionUnit" SET identifier=\'TAMPER\' WHERE id=$1', [unitId])).rejects.toThrow(/immutable/);
    await expect(sql.query('DELETE FROM "ProductionEvent" WHERE "orderId"=$1', [first.id])).rejects.toThrow(/immutable/);
    await login(admin); const settings = await (await admin.get("/api/production/identifier-settings")).json();
    await post(admin, "/api/production/identifier-counter", { expectedLastValue: settings.last, nextValue: settings.last + 5, confirmGap: true, reason: "آزمون فاصله شمارنده" }, 200);
    const nextDraft = { ...draft, number: `M4-GAP-${tag}` }, preview = await post(request, "/api/production/preview", nextDraft, 200); expect(preview.hasGap).toBe(true);
    const gapInput = { order: nextDraft, expectedIdentifiers: preview.units.map((u: { identifier: string }) => u.identifier), confirmIdentifiers: true, acknowledgeGaps: false };
    expect((await request.post("/api/production/orders", { data: gapInput })).status()).toBe(400);
    const second = await post(request, "/api/production/orders", { ...gapInput, acknowledgeGaps: true }); expect(Number(second.units[0].identifier.split("-").at(-1))).toBe(settings.last + 5);
    await expect(sql.query('UPDATE "UnitIdentifierCounter" SET "lastValue"="lastValue"-1 WHERE year=$1', [settings.year])).rejects.toThrow(/cannot decrease/);
    await action(request, "orders", second.id, "CANCEL", { confirmCancellation: true }); expect((await (await request.get(`/api/production/orders/${second.id}`)).json()).status).toBe("CANCELLED");
  } finally { await sql.end(); await admin.dispose(); }
});

test("@db UNIT-05/06/09: preproduction assignment, existing DPE expansion, return and parent constraints", async ({ request }) => {
  test.setTimeout(180000); await login(request, "manager", process.env.SEED_DEMO_PASSWORD!); const tag = randomUUID().slice(0, 8).toUpperCase(), f = await fixture(request, tag);
  const pre = await create(request, { number: `M4-PRE-${tag}`, customerId: null, purposeId: f.preproduction.id, lines: [{ productModelId: f.dpe.id, bomVersionId: f.dpeBom.id, quantity: 1 }, { productModelId: f.dae.id, bomVersionId: f.daeBom.id, quantity: 1 }] });
  expect((await request.post("/api/production/preview", { data: { number: `M4-NO-CUSTOMER-${tag}`, customerName: "Unexpected customer", purposeId: f.preproduction.id, lines: [{ productModelId: f.dpe.id, bomVersionId: f.dpeBom.id, quantity: 1 }] } })).status()).toBe(400);
  const initial = await (await request.get(`/api/production/orders/${pre.id}`)).json(), parentA = initial.units.find((u: { unitType: string }) => u.unitType === "DPE"), child = initial.units.find((u: { unitType: string }) => u.unitType === "DAE");
  await action(request, "units", parentA.id, "ASSIGN", { customerId: f.customerA.id, purposeId: f.purpose.id }); await action(request, "units", child.id, "REPARENT", { parentId: parentA.id });
  const assigned = await (await request.get(`/api/production/units/${child.id}`)).json(); expect(assigned.customerId).toBe(f.customerA.id); expect(assigned.identifier).toBe(child.identifier); expect(assigned.expansionNumber).toBe(1); expect(assigned.customerAssignedAt).toBeTruthy(); expect(assigned.productionStartedAt).toBeNull();
  const other = await create(request, { number: `M4-PARENT-${tag}`, customerId: f.customerB.id, purposeId: f.purpose.id, lines: [{ productModelId: f.dpe.id, bomVersionId: f.dpeBom.id, quantity: 1 }] }), parentB = other.units[0];
  expect((await request.post(`/api/production/units/${child.id}/actions`, { data: { expectedRevision: assigned.revision, action: "REPARENT", parentId: parentB.id, reason: "والد با مشتری متفاوت" } })).status()).toBe(400);
  await action(request, "units", parentA.id, "ASSIGN", { customerId: f.customerB.id, purposeId: f.purpose.id }); expect((await (await request.get(`/api/production/units/${child.id}`)).json()).customerId).toBe(f.customerB.id);
  await action(request, "units", child.id, "REPARENT", { parentId: parentB.id }); await action(request, "units", child.id, "REPARENT", { parentId: parentA.id }); expect((await (await request.get(`/api/production/units/${child.id}`)).json()).expansionNumber).toBe(2);
  const sql = new pg.Client({ connectionString: process.env.DATABASE_URL }); await sql.connect();
  try {
    // Future workflow QC is simulated only in this isolated database; M4 has no manual completion API.
    await sql.query('UPDATE "ProductionUnit" SET status=\'WAREHOUSE\', "productionStartedAt"=COALESCE("productionStartedAt",NOW()) WHERE id=ANY($1::text[])', [[parentA.id, child.id]]);
    await action(request, "units", parentA.id, "DELIVER"); await action(request, "units", child.id, "DELIVER"); await action(request, "units", parentA.id, "RETURN");
    const returned = await (await request.get(`/api/production/units/${child.id}`)).json(); expect(returned.status).toBe("RETURNED"); expect(returned.identifier).toBe(child.identifier); expect(returned.returnedAt).toBeTruthy();
    await expect(sql.query('UPDATE "ProductionUnit" SET "parentId"=NULL,"expansionNumber"=NULL WHERE id=$1', [child.id])).rejects.toThrow(/Unparented DAE/);
  } finally { await sql.end(); }
});
