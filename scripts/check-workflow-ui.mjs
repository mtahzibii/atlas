import { build } from "esbuild";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";
const dir = path.resolve(".cache/workflow-ui"); await mkdir(dir, { recursive: true }); const bundle = path.join(dir, "client.js");
await build({ bundle: true, platform: "browser", define: { "process.env": '{"NODE_ENV":"development"}' }, format: "iife", jsx: "automatic", logLevel: "silent", outfile: bundle, stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import {createRoot} from 'react-dom/client';import {StrictMode} from 'react';import {UnitWorkflowPanel} from './src/modules/workflow/unit-workflow';import {TemplateEditor} from './src/modules/workflow/template-editor';import {WorkflowDashboard} from './src/modules/workflow/dashboard';createRoot(document.getElementById('root')).render(<StrictMode>{location.pathname==='/templates'?<TemplateEditor/>:location.pathname==='/'?<WorkflowDashboard/>:<UnitWorkflowPanel unitId="unit"/>}</StrictMode>);` } });
let css = ""; for (const output of [".next-e2e-3102", ".next"]) { try { const folder = `${output}/static/css`; css = (await Promise.all((await readdir(folder)).filter(f => f.endsWith(".css")).map(f => readFile(`${folder}/${f}`, "utf8")))).join("\n"); if (css) break; } catch {} } if (!css) throw new Error("Build before running the workflow UI check.");
const definitions = ["ORDER", "PARTS", "FINAL"].map((key, i, keys) => ({ key, title: ["دریافت سفارش تولید", "دریافت قطعات از انبار", "کنترل نهایی"][i], executorRoles: ["ADMIN", "MANAGER", "PRODUCTION"], approverRoles: ["ADMIN", "MANAGER"], dependencies: keys.slice(0, i), required: true, fileRequired: i !== 1, notesRequired: false }));
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try { for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
  const context = await browser.newContext(device), page = await context.newPage(), errors = []; page.on("pageerror", e => errors.push(e.message));
  const data = { unit: { id: "unit", orderId: "order", status: "WAITING", revision: 0, order: { files: [{ id: "form", name: "order.pdf", version: 1 }] } }, runs: [{ id: "run", cycle: 1, template: { version: 1 }, steps: definitions.map((definition, position) => ({ id: `s${position}`, position, key: definition.key, definition, status: "NOT_STARTED", attempt: 0, revision: 0, notes: "", atpExecutor: "", atpConfirmed: false, performedById: null, performedBy: null, approvedBy: null, files: [], events: [] })) }], templates: [], actorId: "admin", roleCodes: ["ADMIN"], canExecute: true, canApprove: true, canControl: true };
  const settings = { templates: [{ id: "template", scopeKey: "DEFAULT", version: 1, steps: definitions }], roles: [{ code: "ADMIN", name: "ادمین" }, { code: "MANAGER", name: "مدیر" }, { code: "PRODUCTION", name: "تولید" }], products: [], defaults: definitions };
  let stageWrites = 0, uploads = 0, templateWrites = 0, release = () => {}, gate;
  await page.route("**/*", async route => {
    const req = route.request(), p = new URL(req.url()).pathname;
    if (!p.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="mx-auto max-w-6xl p-5"><div id="root"></div></main></body></html>` });
    if (p === "/api/workflow/units/unit") return route.fulfill({ json: data });
    if (p === "/api/workflow/dashboard") return route.fulfill({ json: { totalTasks: 0, tasks: [], inProduction: 0, warehouse: 0, pendingApproval: 0, canConfigure: true } });
    if (p === "/api/workflow/templates") { if (req.method() === "POST") { templateWrites++; const input = req.postDataJSON(); expect(input.expectedLatestVersion).toBe(1); expect(input.steps[0].title).toBe("دریافت سفارش اصلاح‌شده"); settings.templates = [{ id: "template2", scopeKey: "DEFAULT", version: 2, steps: input.steps }]; return route.fulfill({ status: 201, json: settings.templates[0] }); } return route.fulfill({ json: settings }); }
    if (p.startsWith("/api/workflow/steps/")) {
      const step = data.runs[0].steps.find(s => p.includes(`/${s.id}`));
      if (p.endsWith("/files")) { expect(Number(req.headers()["x-step-revision"])).toBe(step.revision); expect(Number(req.headers()["x-unit-revision"])).toBe(data.unit.revision); uploads++; step.files.push({ id: `file${uploads}`, name: decodeURIComponent(req.headers()["x-file-name"]), title: "سند مرحله", attempt: step.attempt, createdBy: { displayName: "ادمین" }, createdAt: "2026-11-27T12:00:00Z" }); step.revision++; data.unit.revision++; return route.fulfill({ status: 201, json: { id: `file${uploads}` } }); }
      const input = req.postDataJSON(); expect(input.expectedRevision).toBe(step.revision); expect(input.expectedUnitRevision).toBe(data.unit.revision); stageWrites++;
      if (input.action === "START") { step.status = "IN_PROGRESS"; step.attempt++; step.performedById = data.actorId; step.performedBy = { displayName: "ادمین" }; step.startedAt = "2026-11-27T12:00:00Z"; }
      if (input.action === "SAVE") { if (gate) await gate; step.notes = input.notes; }
      if(input.action === "COMPLETE"){step.notes=input.notes;step.status="APPROVED";step.completionMode="DIRECT";step.endedAt="2026-11-28T12:00:00Z";}
      if (input.action === "SUBMIT") { expect(input.notes).toBe("فرم سفارش بررسی شد"); step.notes = input.notes; step.status = "PENDING_APPROVAL"; step.submittedAt = "2026-11-27T12:00:00Z"; }
      if (input.action === "APPROVE") { expect(data.actorId).toBe("manager"); step.status = "APPROVED"; step.approvedBy = { displayName: "مدیر تولید" }; }
      step.events.push({ id: `e${stageWrites}`, action: input.action, reason: input.reason, after: { notes: step.notes, attempt: step.attempt }, createdBy: { displayName: "ثبت‌کننده" }, createdAt: "2026-11-27T12:00:00Z" }); step.revision++; data.unit.revision++;
      return route.fulfill({ json: { id: step.id, revision: step.revision } });
    }
    throw new Error(`Unexpected workflow request: ${p}`);
  });
  try {
    await page.goto("http://atlas.test/unit"); await page.addScriptTag({ path: bundle }); const first = page.locator("#stage-s0"), second = page.locator("#stage-s1");
    await expect(second.getByRole("button", { name: "شروع مرحله", exact: true })).toHaveCount(0);
    await first.locator("summary").first().click();await expect(first.getByRole("link",{name:/دریافت فرم سفارش تولید/})).toBeVisible();await expect(first.getByText("انجام شده",{exact:true})).toBeVisible();await expect(first.locator('input[type="file"]')).toHaveCount(0);expect(uploads).toBe(0);expect(stageWrites).toBe(2);await second.locator("summary").first().click();await expect(second.getByRole("button",{name:"شروع مرحله",exact:true})).toHaveCount(0);await expect(second.getByRole("link",{name:"ثبت سریال قطعات",exact:true})).toHaveAttribute("href","/units/unit?tab=parts");await expect(first.getByText("تاریخچه تلاش‌ها و مستندات",{exact:true})).toHaveCount(0);await page.screenshot({path:path.join(dir,name+".png"),fullPage:true});
    await page.goto("http://atlas.test/templates"); await page.addScriptTag({ path: bundle }); await page.getByLabel("عنوان مرحله 1", { exact: true }).fill("دریافت سفارش اصلاح‌شده"); await page.getByLabel("دلیل انتشار نسخه قالب", { exact: true }).fill("بازنگری مراحل مدل تولید"); await page.getByRole("button", { name: "انتشار نسخه جدید قالب", exact: true }).click(); await expect(page.getByRole("status")).toContainText("نسخه جدید قالب منتشر شد"); expect(templateWrites).toBe(1);
    await page.goto("http://atlas.test/"); await page.addScriptTag({ path: bundle }); await expect(page.getByRole("heading", { name: "داشبورد", exact: true })).toBeVisible(); await expect(page.getByText("هنوز دستگاهی تکمیل نشده است.", { exact: true })).toBeVisible(); expect(errors).toEqual([]);
    console.log(`${name}: direct completion, next stage, template version and empty dashboard passed`);
  } catch (error) { console.log(JSON.stringify({ errors, body: (await page.locator("body").innerText()).slice(0, 7000) })); throw error; } finally { release(); await context.close(); }
} } finally { await browser.close(); }
