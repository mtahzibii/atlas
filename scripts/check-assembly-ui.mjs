import { build } from "esbuild";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";
const dir = path.resolve(".cache/assembly-ui"); await mkdir(dir, { recursive: true });
const bundle = path.join(dir, "client.js");
await build({ bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent", outfile: bundle, stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import {createRoot} from 'react-dom/client';import {ReviewActions} from './src/modules/assembly/review-actions';import {UnitPartsPanel} from './src/modules/assembly/unit-parts-panel';createRoot(document.getElementById('root')).render(location.pathname==="/notifications"?<ReviewActions id="change" revision={0} stale={false}/>:<UnitPartsPanel unitId="unit"/>);` } });
let css = "";
for (const output of [".next-e2e-3102", ".next"]) { try { const folder = `${output}/static/css`; css = (await Promise.all((await readdir(folder)).filter(f => f.endsWith(".css")).map(f => readFile(`${folder}/${f}`, "utf8")))).join("\n"); if (css) break; } catch {} }
if (!css) throw new Error("Build the application before checking assembly layout.");
const models = [{ id: "ram", categoryId: "memory", partNumber: "RAM-01", name: "DDR4", active: true }, { id: "cable", categoryId: "cables", partNumber: "CABLE-01", name: "Cable", active: true }];
const rows = models.map((m, i) => ({ key: `bom-${i}`, categoryId: m.categoryId, categoryName: i ? "کابل" : "RAM", partModelId: m.id, partNumber: m.partNumber, partName: m.name, quantity: 2, serialPolicy: i ? "NONE" : "REQUIRED", requiresTest: !i, optional: false, variable: false, alternativeIds: [], alternatives: [], notes: "" }));
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try {
  for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
    const context = await browser.newContext(device), page = await context.newPage(), errors = [];
    let decision, operations = 0, data = { unit: { id: "unit", identifier: "HB-QA-05-00001", revision: 0, status: "IN_PRODUCTION", partsLockedAt: null }, plan: { rows, version: 0 }, components: [{id:"ram1",rowKey:"bom-0",slot:0,partModelId:"ram",physicalPart:{serial:"PASS-123"},snapshot:{partNumber:"RAM-01"}}], changes: [{id:"old",status:"REJECTED"}], models, categories: [], complete: false, missing: [{ categoryName: "RAM", missing: 2 }], proposal:true,canDirect:true,canManage: true, canApprove: true, canReplace: true };
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", async route => {
      const req = route.request(), p = new URL(req.url()).pathname;
      if (!p.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="mx-auto max-w-6xl p-5"><div id="root"></div></main></body></html>` });
      if (p.endsWith("/check")) { const entries = req.postDataJSON().entries; return route.fulfill({ json: { matches: entries.map((e, index) => ({ index, serial: e.serial.toUpperCase(), level: index && e.serial && entries[0].serial.toUpperCase() === e.serial.toUpperCase() ? "ERROR" : e.serial.startsWith("PASS") ? "OK" : "WARNING", message: index && e.serial && entries[0].serial.toUpperCase() === e.serial.toUpperCase() ? "سریال تکراری است" : e.serial.startsWith("PASS") ? "سابقه تست تأییدشده دارد" : "سابقه تست ندارد", location: null })) } }); }
      if(p==="/api/assembly/changes/change") {decision=req.postDataJSON();return route.fulfill({json:{id:"change"}});}
      if (p.startsWith("/api/assembly/components/")) { operations++; const input = req.postDataJSON(); expect(input.managerApproval).toBeUndefined(); expect(input.action).toBe("CORRECT"); expect(input.serial).toBe("WARN-REPLACEMENT"); expect(input.reason.length).toBeGreaterThan(3); return route.fulfill({ json: { id: "unit" } }); }
      if (p === "/api/assembly/units/unit") return route.fulfill({ json: data });
      throw new Error(`Unexpected request ${p}`);
    });
    try {
      await page.goto("http://atlas.test/units/unit"); await page.addScriptTag({ path: bundle });
      await expect(page.locator("tbody tr")).toHaveCount(4);
      await expect(page.getByText("PASS-123")).toBeVisible();
      await expect(page.getByRole("link",{name:"ثبت سریال"})).toHaveCount(0);
      await expect(page.locator("form,textarea,input")).toHaveCount(0);
      await expect(page.locator("body")).not.toContainText(/سوابق قطعات|سوابق تصمیم|ثبت موردی|درخواست‌های تغییر/);
      await expect(page.getByRole("button",{name:"تعویض"})).toHaveCount(0);
      await expect(page.getByRole("button",{name:"ویرایش قطعات"})).toBeVisible();
      await expect(page.locator("summary")).toHaveCount(0);
      await page.getByRole("button",{name:/ویرایش سریال/}).first().click();
      await page.getByRole("textbox").fill("WARN-REPLACEMENT");
      await page.getByRole("button",{name:/ویرایش سریال/}).first().click();
      await expect(page.getByRole("textbox").first()).toHaveValue("WARN-REPLACEMENT");
      await page.getByRole("textbox").last().press("Escape");
      await expect(page.getByRole("columnheader",{name:"وضعیت ثبت سریال"})).toBeVisible();
      await expect(page.getByRole("columnheader",{name:"وضعیت تست قطعه"})).toBeVisible();
      await page.getByRole("button",{name:"ذخیره سریال"}).click();
      await expect(page.getByRole("textbox")).toHaveCount(0);
      expect(operations).toBe(1);
      await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
      await page.goto("http://atlas.test/notifications"); await page.addScriptTag({path:bundle});
      await expect(page.getByRole("textbox")).toHaveCount(0);
      await page.getByRole("button",{name:"رد",exact:true}).click();
      const dialog=page.getByRole("dialog");
      await expect(dialog.getByRole("button",{name:"ثبت دلیل"})).toBeDisabled();
      await dialog.getByRole("button",{name:"انصراف"}).click();
      expect(decision).toBeUndefined();
      await page.getByRole("button",{name:"رد",exact:true}).click();
      await dialog.getByRole("textbox").fill("مدل اشتباه است");
      await dialog.getByRole("button",{name:"ثبت دلیل"}).click();
      await expect(page.getByRole("status")).toContainText("درخواست رد شد");
      expect(decision).toMatchObject({decision:"REJECT",note:"مدل اشتباه است"});
      await page.goto("http://atlas.test/notifications"); await page.addScriptTag({path:bundle});
      await page.getByRole("button",{name:"تأیید",exact:true}).click();
      await page.getByRole("button",{name:"ثبت بدون توضیحات"}).click();
      await expect(page.getByRole("status")).toContainText("درخواست تأیید شد");
      expect(decision.decision).toBe("APPROVE");
      expect(decision.note).toBe("تأیید تغییر قطعات");
      console.log(name+": parts list, serial correction and message decision passed");
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
