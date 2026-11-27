import { build } from "esbuild";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";

const dir = path.resolve(".cache/production-forms"); await mkdir(dir, { recursive: true });
const bundle = path.join(dir, "client.js");
await build({ bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent", outfile: bundle, stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
import {createRoot} from 'react-dom/client';import {useState} from 'react';import {OrderForm} from './src/modules/production/order-form';import {TestedPartsWorkspace} from './src/modules/tested-parts/workspace';
function Order(){const [saved,setSaved]=useState(false);return saved?<p role="status">saved</p>:<OrderForm options={window.fixture} onSaved={async()=>setSaved(true)} onCancel={()=>{}}/>}
createRoot(document.getElementById('root')).render(location.pathname==='/order'?<Order/>:<TestedPartsWorkspace/>);
` } });
let css = "";
for (const output of [".next-e2e-3102", ".next"]) {
  try { const folder = `${output}/static/css`; css = (await Promise.all((await readdir(folder)).filter(f => f.endsWith(".css")).map(f => readFile(`${folder}/${f}`, "utf8")))).join("\n"); if (css) break; } catch {}
}
if (!css) throw new Error("Run the application build before checking form layout.");
const purposes = ["CUSTOMER_ORDER", "PREPRODUCTION", "EXHIBITION", "TEMPORARY_ORDER", "CUSTOMER_TEST"].map((code, index) => ({ id: `purpose${index}`, code, name: code, active: true, requiresCustomer: [0, 3, 4].includes(index) }));
const products = [
  { id: "hb1", family: "SAB-HB", partNumber: "PBH-A150", name: "HB model one" },
  { id: "hb2", family: "SAB-HB", partNumber: "PBH-A100", name: "HB model two" },
  { id: "dt1", family: "SAB-DT", partNumber: "PDT-A150", name: "DT model" },
].map(p => ({ ...p, active: true, unitType: "DPE", chassisBrand: "SuperMicro", controllerModel: "" }));
const lists = products.map((p, index) => ({ id: `bom${index}`, productModelId: p.id, version: 1, customerId: null, orderReference: "", rows: [{ categoryName: ["CPU", "RAM", "Disk"][index], partName: ["Xeon", "DDR4", "SSD"][index], partNumber: ["CPU-01", "RAM-01", "SSD-01"][index], quantity: [2, 4, 1][index], variable: false, optional: false, notes: "", alternatives: [] }] }));
const fixture = { purposes, products, customers: [{ id: "customer", name: "امور مالیاتی بیرجند", active: true }], boms: lists.map(({ rows, ...b }) => b), parents: [], canManage: true, canControl: true, canCatalog: true, canConfigure: false };
const testedOptions = { categories: [{ id: "cpu", name: "CPU", active: true, serialPolicy: "REQUIRED" }, { id: "ram", name: "RAM", active: true, serialPolicy: "REQUIRED" }], models: [{ id: "cpu1", categoryId: "cpu", name: "Xeon", partNumber: "CPU-01", active: true }, { id: "ram1", categoryId: "ram", name: "DDR4", partNumber: "RAM-01", active: true }], users: [], canManage: true, canStatus: true };
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try {
  for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
    const context = await browser.newContext(device), page = await context.newPage(), errors = [];
    let orderWrites = 0, batchWrites = 0, fileWrites = 0, draft, records = [], heldList = "", releaseLate = () => {}, lateGate;
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), p = url.pathname;
      if (!p.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="mx-auto max-w-6xl p-5"><div id="root"></div></main></body></html>` });
      if (p.startsWith("/api/production/boms/")) {
        const list = lists.find(b => p.endsWith(`/${b.id}`));
        if (list.id === heldList) { heldList = ""; await lateGate; return route.fulfill({ json: list, headers: { "x-old-list": "true" } }); }
        return route.fulfill({ json: list });
      }
      if (p === "/api/production/preview") {
        draft = req.postDataJSON();
        return route.fulfill({ json: {
          year: 1405, generatedAt: "2026-11-27T09:00:00Z", hasGap: false, warnings: [],
          order: { number: draft.number, priority: draft.priority, dueAt: draft.dueAt ? "2026-11-27T00:00:00Z" : null, notes: draft.notes, purpose: fixture.purposes.find(p => p.id === draft.purposeId), customer: draft.customerName ? { id: "customer", name: draft.customerName, code: "TAX-01", description: "واحد مالیاتی", isNew: false } : null },
          lines: draft.lines.map((line, position) => ({ position, quantity: line.quantity, product: { ...fixture.products.find(p => p.id === line.productModelId), description: "مشخصات مدل مرجع" }, bom: lists.find(b => b.id === line.bomVersionId) })),
          units: draft.lines.flatMap((line, index) => Array.from({ length: line.quantity }, (_, ordinal) => ({ identifier: `HB-A150-05-${index}-${ordinal}`, product: fixture.products.find(p => p.id === line.productModelId).partNumber, unitType: "DPE", line: index, ordinal, parentId: null, parentIdentifier: null }))),
        } });
      }
      if (p === "/api/production/orders") { orderWrites++; return route.fulfill({ status: 201, json: { id: "order", number: "QA-001" } }); }
      if (p.endsWith("/files")) { fileWrites++; if (p.startsWith("/api/tested-parts/")) { expect(p).toContain("/batches/"); expect(decodeURIComponent(req.headers()["x-file-name"])).toBe("aggregate.log"); } return route.fulfill({ status: 201, json: { id: "file" } }); }
      if (p === "/api/tested-parts/options") return route.fulfill({ json: testedOptions });
      if (p === "/api/tested-parts") return route.fulfill({ json: { total: records.length, items: records } });
      if (p.endsWith("/serials/check")) return route.fulfill({ json: { matches: [] } });
      if (p === "/api/tested-parts/batches") {
        batchWrites++; const data = req.postDataJSON(); expect(data.partModelId).toBe("cpu1"); expect(data.parts).toHaveLength(batchWrites === 1 ? 2 : 1);
        records = data.parts.map((part, i) => ({ ...part, id: `part${i}`, status: "FREE", revision: 0, everInstalled: false, testedAt: "2026-11-27T00:00:00Z", createdBy: { displayName: "Hardware" }, partModel: { partNumber: "CPU-01", name: "Xeon", category: { name: "CPU" } }, batch: { id: "batch", code: "TST-TEST", files: [] }, files: [], events: [] }));
        return route.fulfill({ status: 201, json: { id: "batch", code: "TST-TEST", parts: records } });
      }
      if (p.startsWith("/api/tested-parts/part")) return route.fulfill({ json: records.find(r => p.endsWith(`/${r.id}`)) });
      throw new Error(`Unexpected request ${p}`);
    });
    try {
      await page.goto("http://atlas.test/order"); await page.evaluate(value => { window.fixture = value; }, fixture); await page.addScriptTag({ path: bundle });
      const purpose = page.getByLabel("هدف تولید", { exact: true }), customer = page.getByLabel("نام مشتری", { exact: true });
      await expect(customer).toHaveCount(0); await expect(page.locator("select").first()).toHaveAttribute("id", await purpose.getAttribute("id"));
      for (const code of ["purpose0", "purpose3", "purpose4"]) { await purpose.selectOption(code); await expect(customer).toBeVisible(); }
      await customer.fill("Old customer"); await purpose.selectOption("purpose1"); await expect(customer).toHaveCount(0); await purpose.selectOption("purpose2"); await expect(customer).toHaveCount(0);
      await purpose.selectOption("purpose0"); await expect(customer).toHaveValue(""); await customer.fill("امور مالیاتی بیرجند");
      const number = page.getByLabel("شماره سفارش", { exact: true }); await number.fill("QA-001");
      const a = await number.boundingBox(), b = await customer.boundingBox(); expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(a.height).toBe(b.height);
      const family = page.getByLabel("نوع محصول", { exact: true }), model = page.getByLabel("مدل محصول", { exact: true }), lom = page.getByLabel("LOM", { exact: true }), region = page.getByRole("region", { name: "لیست قطعات مدل انتخاب‌شده" });
      await expect(model.locator("option")).toHaveCount(1); await family.selectOption("SAB-HB"); await expect(model.locator("option")).toHaveCount(3); await model.selectOption("hb1"); await expect(lom).toHaveValue("bom0"); await expect(region).toContainText("CPU-01");
      await expect(region.locator("details")).toHaveAttribute("open", ""); await region.locator("summary").click(); await expect(region.getByRole("table")).toHaveCount(0); await region.locator("summary").click(); await expect(region.getByRole("table")).toBeVisible();
      await page.getByLabel("تعداد", { exact: true }).fill("3"); await expect(region.locator("tbody tr td").nth(3)).toHaveText("۶");
      heldList = "bom1"; lateGate = new Promise(resolve => { releaseLate = resolve; });
      await model.selectOption("hb2"); await expect(region).not.toContainText("CPU-01");
      await model.selectOption("hb1"); await expect(region).toContainText("CPU-01");
      const oldListResponse = page.waitForResponse(response => response.headers()["x-old-list"] === "true");
      releaseLate(); await (await oldListResponse).finished();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(region).toContainText("CPU-01"); await expect(region).not.toContainText("RAM-01");
      await model.selectOption("hb2"); await expect(region).toContainText("RAM-01"); await expect(region).not.toContainText("CPU-01");
      await family.selectOption("SAB-DT"); await expect(model).toHaveValue(""); await expect(lom).toHaveValue(""); await expect(region).toHaveCount(0); await expect(model.locator("option")).toHaveCount(2);
      await model.selectOption("dt1"); await expect(region).toContainText("SSD-01");
      await family.selectOption("WipeClone"); await expect(model.locator("option")).toHaveCount(1); await expect(page.getByText(/برای این نوع محصول هنوز مدل فعالی/)).toBeVisible();
      await family.selectOption("SAB-HB"); await model.selectOption("hb1"); await expect(region).toContainText("CPU-01");
      await expect(page.getByRole("group", { name: "سفارش ۱", exact: true })).toBeVisible();
      await page.getByLabel("توضیحات سفارش", { exact: true }).fill("توضیحات کامل سفارش آزمایشی"); await page.getByLabel("اولویت", { exact: true }).selectOption("URGENT");
      await page.getByLabel("تاریخ تحویل مورد انتظار", { exact: true }).fill("۱۴۰۵/۰۹/۰۶");
      await expect(page.getByRole("button", { name: "انتخاب فایل برای فرم سفارش تولید", exact: true })).toBeVisible();
      await page.getByLabel("فرم سفارش تولید", { exact: true }).setInputFiles({ name: "order-form.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\norder") });
      await page.screenshot({ path: path.join(dir, `${name}-order.png`), fullPage: true });
      await purpose.selectOption("purpose1"); await page.getByRole("button", { name: "مرحله بعد", exact: true }).click(); await expect(page.getByLabel("مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم", { exact: true })).toBeVisible(); expect(draft.customerName).toBe(""); expect(draft.customerId).toBeNull(); expect(orderWrites).toBe(0);
      await expect(page.getByRole("heading", { name: "پیش‌نمایش سفارش", exact: true })).toBeVisible(); await expect(page.getByText("توضیحات کامل سفارش آزمایشی", { exact: true })).toBeVisible(); await expect(page.getByText(/order-form.pdf/)).toBeVisible(); await expect(page.getByText("فوری", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "ثبت نهایی سفارش", exact: true })).toBeDisabled();
      await page.getByRole("button", { name: "مرحله قبل و اصلاح", exact: true }).click(); await expect(page.getByLabel("توضیحات سفارش", { exact: true })).toHaveValue("توضیحات کامل سفارش آزمایشی"); await expect(page.getByText("order-form.pdf", { exact: false })).toBeVisible();
      await purpose.selectOption("purpose0"); await customer.fill("امور مالیاتی بیرجند"); await page.getByRole("button", { name: "مرحله بعد", exact: true }).click(); await expect(page.getByText("TAX-01", { exact: true })).toBeVisible(); await expect(page.getByText("واحد مالیاتی", { exact: true })).toBeVisible(); await expect(page.getByRole("cell", { name: "CPU-01", exact: false })).toBeVisible();
      await page.screenshot({ path: path.join(dir, `${name}-confirmation.png`), fullPage: true });
      await page.getByLabel("مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم", { exact: true }).check(); await page.getByRole("button", { name: "ثبت نهایی سفارش", exact: true }).click(); await expect(page.getByRole("status")).toHaveText("saved"); expect(orderWrites).toBe(1);
      expect(fileWrites).toBe(1); fileWrites = 0;
      console.log(`${name}: purpose, alignment, family/model filtering, LOM rows and totals passed`);
      await page.goto("http://atlas.test/tested"); await page.addScriptTag({ path: bundle });
      const search = page.getByLabel("جستجوی سریال، مدل یا گروه", { exact: true }), create = page.getByRole("button", { name: "ثبت قطعه تست‌شده", exact: true });
      await expect(search).toBeVisible(); await expect(create).toBeEnabled(); expect((await create.boundingBox()).y).toBeGreaterThan((await search.boundingBox()).y);
      await create.click(); await expect(page.getByLabel("جستجوی دسته", { exact: true })).toHaveCount(0); await expect(page.getByLabel("جستجوی مدل یا پارت‌نامبر", { exact: true })).toHaveCount(0);
      const part = page.getByLabel("قطعه", { exact: true }), partModel = page.getByLabel("مدل قطعه", { exact: true });
      await expect(partModel.locator("option")).toHaveCount(1); await part.selectOption("ram"); await expect(partModel.locator("option")).toHaveCount(2); await partModel.selectOption("ram1"); await part.selectOption("cpu"); await expect(partModel).toHaveValue(""); await expect(partModel.locator('option[value="ram1"]')).toHaveCount(0); await partModel.selectOption("cpu1");
      await page.getByLabel("تعداد قطعات", { exact: true }).fill("2"); await page.getByLabel("سریال ردیف 1", { exact: true }).fill("SCAN-001"); await page.getByLabel("سریال ردیف 1", { exact: true }).press("Enter"); await expect(page.getByLabel("سریال ردیف 2", { exact: true })).toBeFocused(); await page.getByLabel("سریال ردیف 2", { exact: true }).fill("SCAN-002");
      const aggregate = page.getByLabel("آیا لاگ تجمیعی وجود دارد؟", { exact: true }), aggregateFile = page.getByLabel("لاگ قطعه تست‌شده", { exact: true });
      await expect(aggregateFile).toHaveCount(0); expect((await aggregate.boundingBox()).y).toBeGreaterThan((await page.getByLabel("سریال ردیف 2", { exact: true }).boundingBox()).y);
      await aggregate.check(); await aggregateFile.setInputFiles({ name: "aggregate.log", mimeType: "text/plain", buffer: Buffer.from("aggregate") }); await expect(page.getByText("aggregate.log", { exact: false })).toBeVisible(); await aggregate.uncheck(); await expect(aggregateFile).toHaveCount(0);
      await aggregate.check(); await expect(page.getByText("aggregate.log", { exact: false })).toHaveCount(0); await aggregate.uncheck();
      await expect(page.getByLabel("توضیحات", { exact: true })).toHaveAttribute("rows", "3"); await page.getByLabel("توضیحات", { exact: true }).fill("خط اول\nخط دوم\nخط سوم");
      expect(await page.locator('input[type="file"]').evaluateAll(inputs => inputs.every(input => !input.required))).toBe(true);
      await page.screenshot({ path: path.join(dir, `${name}-tested.png`), fullPage: true }); await page.getByRole("button", { name: "ثبت نهایی گروه", exact: true }).click(); await expect(page.getByRole("heading", { name: "SCAN-001", exact: true })).toBeVisible(); expect(batchWrites).toBe(1); expect(fileWrites).toBe(0); expect(errors).toEqual([]);
      console.log(`${name}: filters precede registration, dependent part models and log-free registration passed`);
      await page.getByRole("button", { name: "بازگشت به فهرست", exact: true }).click(); await create.click(); await part.selectOption("cpu"); await partModel.selectOption("cpu1"); await page.getByLabel("سریال ردیف 1", { exact: true }).fill("SCAN-003");
      await aggregate.check(); await aggregateFile.setInputFiles({ name: "aggregate.log", mimeType: "text/plain", buffer: Buffer.from("aggregate") });
      await page.getByRole("button", { name: "ثبت نهایی گروه", exact: true }).click(); await expect(page.getByRole("heading", { name: "SCAN-003", exact: true })).toBeVisible(); expect(batchWrites).toBe(2); expect(fileWrites).toBe(1);
      console.log(`${name}: opt-in aggregate log uploads once for the complete registration`);
    } finally { releaseLate(); await context.close(); }
  }
} finally { await browser.close(); }
