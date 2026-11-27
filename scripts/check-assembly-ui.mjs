import { build } from "esbuild";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";
const dir = path.resolve(".cache/assembly-ui"); await mkdir(dir, { recursive: true });
const bundle = path.join(dir, "client.js");
await build({ bundle: true, platform: "browser", format: "iife", jsx: "automatic", logLevel: "silent", outfile: bundle, stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import {createRoot} from 'react-dom/client';import {UnitPartsPanel} from './src/modules/assembly/unit-parts-panel';createRoot(document.getElementById('root')).render(<UnitPartsPanel unitId="unit"/>);` } });
let css = "";
for (const output of [".next-e2e-3102", ".next"]) { try { const folder = `${output}/static/css`; css = (await Promise.all((await readdir(folder)).filter(f => f.endsWith(".css")).map(f => readFile(`${folder}/${f}`, "utf8")))).join("\n"); if (css) break; } catch {} }
if (!css) throw new Error("Build the application before checking assembly layout.");
const models = [{ id: "ram", categoryId: "memory", partNumber: "RAM-01", name: "DDR4", active: true }, { id: "cable", categoryId: "cables", partNumber: "CABLE-01", name: "Cable", active: true }];
const rows = models.map((m, i) => ({ key: `bom-${i}`, categoryId: m.categoryId, categoryName: i ? "کابل" : "RAM", partModelId: m.id, partNumber: m.partNumber, partName: m.name, quantity: 2, serialPolicy: i ? "NONE" : "REQUIRED", requiresTest: !i, optional: false, variable: false, alternativeIds: [], alternatives: [], notes: "" }));
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try {
  for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
    const context = await browser.newContext(device), page = await context.newPage(), errors = [];
    let saved = 0, operations = 0, data = { unit: { id: "unit", identifier: "HB-QA-05-00001", revision: 0, status: "IN_PRODUCTION", partsLockedAt: null }, plan: { rows, version: 0 }, components: [], changes: [], models, categories: [], complete: false, missing: [{ categoryName: "RAM", missing: 2 }], canManage: true, canApprove: true, canReplace: true };
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/*", async route => {
      const req = route.request(), p = new URL(req.url()).pathname;
      if (!p.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="mx-auto max-w-6xl p-5"><div id="root"></div></main></body></html>` });
      if (p.endsWith("/check")) { const entries = req.postDataJSON().entries; return route.fulfill({ json: { matches: entries.map((e, index) => ({ index, serial: e.serial.toUpperCase(), level: index && e.serial && entries[0].serial.toUpperCase() === e.serial.toUpperCase() ? "ERROR" : e.serial.startsWith("PASS") ? "OK" : "WARNING", message: index && e.serial && entries[0].serial.toUpperCase() === e.serial.toUpperCase() ? "سریال تکراری است" : e.serial.startsWith("PASS") ? "سابقه تست تأییدشده دارد" : "سابقه تست ندارد", location: null })) } }); }
      if (p.endsWith("/install")) {
        saved++; const input = req.postDataJSON(); expect(input.entries).toHaveLength(4); expect(input.entries.filter(e => !e.serial)).toHaveLength(2); expect(input.entries[1].serial).toBe("WARN-2");
        data.components = input.entries.map((e, i) => ({ ...e, id: `c${i}`, physicalPartId: e.serial ? `p${i}` : null, physicalPart: e.serial ? { id: `p${i}`, serial: e.serial, testedPart: i === 0 ? { result: "PASS" } : null } : null, snapshot: rows.find(r => r.key === e.rowKey), installedAt: "2026-11-27T09:00:00Z", installedBy: { displayName: "مدیر تولید" }, removedAt: null, removedBy: null })); data = { ...data, unit: { ...data.unit, revision: 1 }, complete: true, missing: [] };
        return route.fulfill({ status: 201, json: { installed: 4, warnings: 1 } });
      }
      if (p.startsWith("/api/assembly/components/")) { operations++; const input = req.postDataJSON(); expect(input.action).toBe("REPLACE"); expect(input.serial).toBe("WARN-REPLACEMENT"); expect(input.reason.length).toBeGreaterThan(3); return route.fulfill({ json: { id: "unit" } }); }
      if (p === "/api/assembly/units/unit") return route.fulfill({ json: data });
      throw new Error(`Unexpected request ${p}`);
    });
    try {
      await page.goto("http://atlas.test/units/unit"); await page.addScriptTag({ path: bundle });
      const first = page.getByLabel("سریال ردیف 1 جایگاه 1", { exact: true }), second = page.getByLabel("سریال ردیف 1 جایگاه 2", { exact: true });
      await first.fill("PASS-1"); await first.press("Enter"); await expect(second).toBeFocused(); expect(saved).toBe(0);
      await second.fill("pass-1"); await expect(page.getByText("سریال تکراری است", { exact: true })).toBeVisible(); await expect(page.getByRole("button", { name: "ثبت قطعات دستگاه", exact: true })).toBeDisabled();
      await second.fill("warn-2"); await expect(page.getByText("⚠ سابقه تست ندارد", { exact: true })).toBeVisible();
      await page.getByLabel("دریافت بدون سریال کابل", { exact: true }).check(); await expect(page.getByLabel("تعداد دریافت کابل", { exact: true })).toHaveValue("2");
      // Exercise camera resource cleanup with a local canvas stream and a fake detector, without hardware access.
      await page.evaluate(() => {
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 32; const stream = canvas.captureStream(5); window.qaTracks = stream.getTracks();
        window.BarcodeDetector = class { async detect() { return []; } };
        Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => stream } });
      });
      await page.getByRole("button", { name: "دوربین ردیف 1 جایگاه 1", exact: true }).click(); await expect(page.getByRole("dialog")).toBeVisible(); await expect(page.locator("video")).toBeVisible();
      await expect.poll(() => page.evaluate(() => !!document.querySelector("video")?.srcObject)).toBe(true);
      await page.getByRole("button", { name: "بستن دوربین", exact: true }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); await expect.poll(() => page.evaluate(() => window.qaTracks.every(t => t.readyState === "ended"))).toBe(true);
      await page.getByRole("button", { name: "ثبت قطعات دستگاه", exact: true }).click(); await expect(page.getByRole("status").filter({ hasText: "بدون سابقه تست نصب شد" })).toBeVisible(); expect(saved).toBe(1);
      await expect(page.getByRole("button", { name: "تعویض", exact: true })).toHaveCount(4); await expect(page.getByRole("link", { name: "PASS-1", exact: true })).toHaveAttribute("href", "/serials?serial=PASS-1");
      data.unit.partsLockedAt = "2026-11-27T09:00:00Z"; data.unit.status = "RETURNED";
      await page.getByRole("button", { name: "تازه کردن قطعات", exact: true }).click(); await expect(page.getByRole("button", { name: "اصلاح", exact: true })).toHaveCount(0); await expect(page.getByRole("button", { name: "ثبت قطعات دستگاه", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "تعویض", exact: true }).first().click(); await page.getByLabel("سریال قطعه جدید", { exact: true }).fill("WARN-REPLACEMENT"); await page.getByLabel("یادداشت عملیات", { exact: true }).fill("تعویض قطعه برگشتی مشتری"); await page.getByRole("button", { name: "ثبت عملیات قطعه", exact: true }).click(); await expect(page.getByRole("dialog")).toHaveCount(0); expect(operations).toBe(1);
      await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(errors).toEqual([]);
      console.log(`${name}: scanner, duplicate warning, counts, camera cleanup, completion lock and replacement passed`);
    } finally { await context.close(); }
  }
} finally { await browser.close(); }
