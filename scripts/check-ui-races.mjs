import { build } from "esbuild";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";

// Runs the actual components against controlled responses; PostgreSQL is not required.
const dir = path.resolve(".cache/ui-races");
await mkdir(dir, { recursive: true });
const bundle = path.join(dir, "client.js");
await build({ define:{"process.env":'{"NODE_ENV":"development"}'},bundle: true, jsx: "automatic", platform: "browser", format: "iife", outfile: bundle, logLevel: "silent", stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
import {useState} from 'react';import {createRoot} from 'react-dom/client';
import {Select} from './src/modules/catalog/catalog-workspace';import {PartDetail} from './src/modules/tested-parts/part-detail';
function Catalog(){const [value,setValue]=useState('first');return <Select label="مدل محصول" value={value} onChange={setValue}><option value="first">DE-2U2524A</option><option value="target">PBH-QA-TEST</option></Select>}
const options={canManage:true,canStatus:true,categories:[],models:[],users:[]};
function Detail(){const [id,setId]=useState("old");window.showCurrent=()=>setId("part");return <PartDetail id={id} options={options} onChanged={async()=>{}}/>;}
createRoot(document.getElementById('root')).render(location.pathname==='/catalog'?<Catalog/>:<Detail/>);
` } });
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try {
  for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
    const context = await browser.newContext(device), page = await context.newPage(), errors = [];
    let reads = 0, written;
    let releaseFirst; const firstRead=new Promise(resolve=>{releaseFirst=resolve;});
    let releaseOld, oldSent;
    const gate = new Promise(resolve => { releaseOld = resolve; });
    const sent = new Promise(resolve => { oldSent = resolve; });
    const original = { id: "part", serial: "SCAN-001", status: "FREE", result: "PASS", revision: 0, everInstalled: false, testedAt: "2026-11-27T00:00:00Z", createdBy: { displayName: "Hardware" }, partModel: { name: "CPU", partNumber: "CPU-01", category: { name: "CPU" } }, batch: { id: "batch", code: "TST-QA", files: [] }, files: [], events: [] };
    let row = structuredClone(original);
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const request = route.request(), pathname = new URL(request.url()).pathname;
      if (!pathname.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>' });
      if (pathname !== "/api/tested-parts/part" && pathname !== "/api/tested-parts/old") throw new Error(`Unexpected request: ${pathname}`);
      if (request.method() === "PATCH") {
        written = request.postDataJSON();
        row = { ...row, ...written, revision: row.revision + 1 };
        return route.fulfill({ json: row });
      }
      if (++reads === 1) {
        releaseFirst();
        await gate;
        await route.fulfill({ json: original, headers: { "x-regression-stale": "true" } });
        oldSent(); return;
      }
      return route.fulfill({ json: row });
    });
    try {
      await page.goto("http://atlas.test/catalog"); await page.addScriptTag({ path: bundle });
      const model = page.getByLabel("مدل محصول", { exact: true });
      await model.click();await page.getByRole("option",{name:"PBH-QA-TEST"}).click();await expect(model).toHaveText("PBH-QA-TEST");
      console.log(`${name}: exact catalog label selects the product`);
      await page.goto("http://atlas.test/part"); await page.addScriptTag({ path: bundle });
      await firstRead; await page.evaluate(()=>window.showCurrent());
      await expect(page.getByRole("heading", { name: "SCAN-001", exact: true })).toBeVisible();
      await page.getByText("اصلاح با ثبت سابقه",{exact:true}).click();
      await page.getByLabel("نوع تغییر", { exact: true }).click();
      await page.locator('[role="option"][data-value="serial"]').click();
      const serial = page.getByLabel("سریال اصلاح‌شده", { exact: true });
      await serial.fill("SCAN-001-FIX");
      const stale = page.waitForResponse(response => response.headers()["x-regression-stale"] === "true");
      releaseOld(); await sent; await (await stale).finished();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expect(serial).toHaveValue("SCAN-001-FIX");
      await page.getByLabel("دلیل تغییر", { exact: true }).fill("اصلاح اسکن اولیه");
      await page.getByRole("button", { name: "ثبت تغییر", exact: true }).click();
      await expect(page.getByRole("heading", { name: "SCAN-001-FIX", exact: true })).toBeVisible();
      expect(written.serial).toBe("SCAN-001-FIX"); expect(errors).toEqual([]);
      console.log(`${name}: late initial response preserves the edited serial and PATCH body`);
    } finally { releaseOld(); await context.close(); }
  }
} finally { await browser.close(); }
