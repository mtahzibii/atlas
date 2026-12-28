import { build } from "esbuild";
import { mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { chromium, devices, expect } from "@playwright/test";
const dir = path.resolve(".cache/workflow-ui"); await mkdir(dir, { recursive: true }); const bundle = path.join(dir, "client.js");
await build({ bundle: true, platform: "browser", define: { "process.env": '{"NODE_ENV":"development"}' }, format: "iife", jsx: "automatic", logLevel: "silent", outfile: bundle, stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import {createRoot} from 'react-dom/client';import {StrictMode} from 'react';import {InboxList} from './src/components/inbox-list';import {InboxMessage} from './src/modules/assembly/review-actions';import {UnitWorkflowPanel} from './src/modules/workflow/unit-workflow';import {TemplateEditor} from './src/modules/workflow/template-editor';import {WorkflowDashboard} from './src/modules/workflow/dashboard';createRoot(document.getElementById('root')).render(<StrictMode>{location.pathname==='/mail'?<InboxList pendingOnly={false} items={["a","b","c"].map((id,i)=>({id,messageId:id,title:"قطعات",productionId:600+i,by:"مدیر",date:new Date(),status:"تأیید شد",reply:true,reason:""}))}/>:location.pathname==='/notifications'?<InboxMessage item={{id:"s1",title:"ثبت سریال",productionId:600,by:"کارشناس",revision:2,stepRevision:0,date:new Date(),status:"در انتظار بررسی",reason:""}}/>:location.pathname==='/templates'?<TemplateEditor/>:location.pathname==='/'?<WorkflowDashboard/>:<UnitWorkflowPanel unitId="unit" documentsOnly={location.pathname==="/history"} deviceHistory={[
  ...["PARTS_DRAFT","PARTS_PLAN_REQUESTED","PARTS_PLAN_REJECT"].map((action,i)=>({
    title:["پیش‌نویس تغییر قطعات","درخواست تغییر LOM","رد تغییر LOM"][i],content:"افزودن شاسی",
    event:{id:"parts"+i,action,after:{changeId:"req123"},reason:i===2?"مدل شاسی صحیح نیست":"افزودن شاسی",createdAt:"2026-11-29T14:00:00Z",createdBy:{displayName:"مدیر"}}
  })),
  ...[1,2,3].map(i=>({title:"نصب قطعه",content:"",event:{id:"install"+i,action:"COMPONENT_INSTALLED",after:{requestId:"batch456",partName:"RAM",serial:"SN"+i},reason:"افزایش حافظه",createdAt:"2026-11-29T13:00:0"+i+"Z",createdBy:{displayName:"کارشناس"}}})),
  {title:"رویداد تکراری",content:"",event:{id:"mirror",action:"WORKFLOW_APPROVE",before:{stepId:"s1"},createdAt:"2026-11-28T14:00:00Z",createdBy:{displayName:"مدیر"}}},
  ...Array.from({length:12},(_,i)=>({title:"تغییر وضعیت",content:"متوقف",event:{id:"status"+i,action:"PAUSE",createdAt:"2026-11-27T14:00:00Z",createdBy:{displayName:"مدیر"}}}))
]}/>}</StrictMode>);` } });
let css = ""; for (const output of [".next-e2e-3102", ".next"]) { try { const folder = `${output}/static/css`; css = (await Promise.all((await readdir(folder)).filter(f => f.endsWith(".css")).map(f => readFile(`${folder}/${f}`, "utf8")))).join("\n"); if (css) break; } catch {} } if (!css) throw new Error("Build before running the workflow UI check.");
const definitions = ["ORDER", "PARTS", "FINAL"].map((key, i, keys) => ({ key, title: ["دریافت سفارش تولید", "دریافت قطعات از انبار", "کنترل نهایی"][i], executorRoles: ["ADMIN", "MANAGER", "PRODUCTION"], approverRoles: ["ADMIN", "MANAGER"], dependencies: keys.slice(0, i), required: true, fileRequired: i !== 1, notesRequired: false }));
const browser = await chromium.launch({ headless: true, ...(process.env.ATLAS_BROWSER_CHANNEL || process.platform === "win32" ? { channel: process.env.ATLAS_BROWSER_CHANNEL || "chrome" } : {}) });
try { for (const [name, device] of [["desktop", devices["Desktop Chrome"]], ["tablet", devices["iPad (gen 7)"]]]) {
  const context = await browser.newContext(device), page = await context.newPage(), errors = []; page.on("pageerror", e => errors.push(e.message));
  const data = { unit: { id: "unit", orderId: "order", status: "WAITING", revision: 0, order: { files: [{ id: "form", name: "order.pdf", version: 1 }] } }, runs: [{ id: "run", cycle: 1, template: { version: 1 }, steps: definitions.map((definition, position) => ({ id: `s${position}`, position, key: definition.key, definition, status: "NOT_STARTED", attempt: 0, revision: 0, notes: "", atpExecutor: "", atpConfirmed: false, performedById: null, performedBy: null, approvedBy: null, files: [], events: [] })) }], templates: [], actorId: "admin", roleCodes: ["ADMIN"], canExecute: true, canApprove: true, canControl: true };
  const settings = { templates: [{ id: "template", scopeKey: "DEFAULT", version: 1, steps: definitions }], roles: [{ code: "ADMIN", name: "ادمین" }, { code: "MANAGER", name: "مدیر" }, { code: "PRODUCTION", name: "تولید" }], products: [{id:"model",family:"SAB-HB",partNumber:"SAB-QA"}], checklistTemplates:[{code:"HW_CHECK",title:"کنترل نصب",scopeKey:"DEFAULT"}], defaults: definitions };
  const deletions=[];
  let stageWrites = 0, uploads = 0, templateWrites = 0, release = () => {}, gate;
  await page.route("**/*", async route => {
    const req = route.request(), p = new URL(req.url()).pathname;
    if (!p.startsWith("/api/")) return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="mx-auto max-w-6xl p-5"><div id="root"></div></main></body></html>` });
    if(p==="/api/workflow/notifications/dismiss"){
      deletions.push(req.postDataJSON().ids);return route.fulfill({json:{count:deletions.at(-1).length}});
    }
    if (p === "/api/workflow/units/unit") return route.fulfill({ json: data });
    if (p === "/api/workflow/dashboard") return route.fulfill({ json: { totalDevices:0,producedDevices:0,productionOrderCount:0,customerCount:0,testedPartCount:0,purposeStats:[],modelStats:[],recentDevices:[],recentParts:[],statusCounts:{},totalTasks: 0, tasks: [], inProduction: 0, warehouse: 0, pendingApproval: 0, canConfigure: true } });
    if (p === "/api/workflow/templates") { if (req.method() === "POST") { templateWrites++; const input = req.postDataJSON(); if(input.scopeKey === "MODEL:model"){
        expect(input.expectedLatestVersion).toBe(0);
        expect(input.steps).toHaveLength(2); const custom = input.steps[1];
        expect(custom).toMatchObject({title:"تست دیسک",fileEnabled:true,fileRequired:true,fileTitle:"گزارش دیسک",notesRequired:true,checklistCode:"HW_CHECK",dependencies:[input.steps[0].key],executorRoles:["ADMIN","PRODUCTION"],approverRoles:["ADMIN","MANAGER"]});
        expect(input.steps[0]).toMatchObject({required:false,approvalRequired:false});expect(custom.approvalRequired).toBe(true);
        return route.fulfill({status:201,json:{...input,version:1}});
      }
      expect(input.expectedLatestVersion).toBe(1); expect(input.steps[0].title).toBe("دریافت سفارش اصلاح‌شده"); settings.templates = [{ id: "template2", scopeKey: "DEFAULT", version: 2, steps: input.steps }]; return route.fulfill({ status: 201, json: settings.templates[0] }); } return route.fulfill({ json: settings }); }
    if (p.startsWith("/api/workflow/steps/")) {
      const step = data.runs[0].steps.find(s => p.includes(`/${s.id}`));
      if (p.endsWith("/files")) { expect(Number(req.headers()["x-step-revision"])).toBe(step.revision); expect(Number(req.headers()["x-unit-revision"])).toBe(data.unit.revision); uploads++; step.files.push({ id: `file${uploads}`, name: decodeURIComponent(req.headers()["x-file-name"]), title: "سند مرحله", attempt: step.attempt, createdBy: { displayName: "ادمین" }, createdAt: "2026-11-27T12:00:00Z" }); step.revision++; data.unit.revision++; return route.fulfill({ status: 201, json: { id: `file${uploads}` } }); }
      const input = req.postDataJSON(); expect(input.expectedRevision).toBe(step.revision); expect(input.expectedUnitRevision).toBe(data.unit.revision); stageWrites++;
      if (["START","REVISE"].includes(input.action)) { step.status = "IN_PROGRESS"; step.attempt++; step.performedById = data.actorId; step.performedBy = { displayName: "ادمین" }; step.startedAt = "2026-11-27T12:00:00Z"; }
      if (input.action === "SAVE") { if (gate) await gate; step.notes = input.notes; }
      if(input.action === "COMPLETE"){step.notes=input.notes;step.status="APPROVED";step.completionMode="DIRECT";step.endedAt="2026-11-28T12:00:00Z";}
      if (input.action === "SUBMIT") { expect(input.notes).toBe("فرم سفارش بررسی شد"); step.notes = input.notes; step.status = "PENDING_APPROVAL"; step.submittedAt = "2026-11-27T12:00:00Z"; }
      if (input.action === "APPROVE") { expect(data.actorId).toBe("manager"); step.status = "APPROVED"; step.endedAt="2026-11-28T14:00:00Z"; step.approvedBy = { displayName: "مدیر تولید" }; }
      step.events.push({ id: `e${stageWrites}`, action: input.action, reason: input.reason, after: { notes: step.notes, attempt: step.attempt }, createdBy: { displayName: "ثبت‌کننده" }, createdAt: "2026-11-27T12:00:00Z" }); step.revision++; data.unit.revision++;
      return route.fulfill({ json: { id: step.id, revision: step.revision } });
    }
    throw new Error(`Unexpected workflow request: ${p}`);
  });
  try {
    await page.goto("http://atlas.test/unit"); await page.addScriptTag({ path: bundle }); const first = page.locator("#stage-s0"), second = page.locator("#stage-s1");
    await expect(second.getByRole("button", { name: "شروع مرحله", exact: true })).toHaveCount(0);
    await first.locator("summary").first().click();await expect(first.getByRole("link",{name:/دریافت فرم سفارش تولید/})).toBeVisible();await expect(first.getByText("انجام شده",{exact:true})).toBeVisible();await expect(first.locator('input[type="file"]')).toHaveCount(0);expect(uploads).toBe(0);expect(stageWrites).toBe(2);await second.locator("summary").first().click();await expect(second.getByRole("button",{name:"شروع مرحله",exact:true})).toHaveCount(0);await expect(second.getByRole("link",{name:"ثبت سریال قطعات",exact:true})).toHaveAttribute("href","/units/unit?tab=parts&entry=serial");await expect(first.getByText("تاریخچه تلاش‌ها و مستندات",{exact:true})).toHaveCount(0);await page.screenshot({path:path.join(dir,name+".png"),fullPage:true});
    Object.assign(data.runs[0].steps[1], {status:"PENDING_APPROVAL",attempt:1,performedById:"admin",performedBy:{displayName:"ادمین"}});
    for (const actor of ["admin","manager"]) {
      data.actorId=actor;
      data.roleCodes=[actor.toUpperCase()];
      await page.goto("http://atlas.test/unit");await page.addScriptTag({path:bundle});
      await second.locator("summary").first().click();
      await expect(second.getByRole("button",{name:"تأیید مرحله",exact:true})).toHaveCount(0);
      if(actor==="admin")continue;
      await page.goto("http://atlas.test/notifications");await page.addScriptTag({path:bundle});
      await page.getByRole("button",{name:"رد",exact:true}).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(stageWrites).toBe(2);
      await page.getByRole("button",{name:"انصراف"}).click();
      await page.getByRole("button",{name:"تأیید",exact:true}).click();
      await expect(page.getByRole("dialog").getByRole("textbox")).toHaveCSS("direction","rtl");
      await page.getByRole("dialog").getByRole("textbox").fill("تعداد قطعات بررسی شد");
      await page.getByRole("button",{name:"ثبت تأیید",exact:true}).click();
      await expect(page.getByRole("status")).toContainText("درخواست تأیید شد");
      expect(page.url()).toBe("http://atlas.test/notifications");
      expect(data.runs[0].steps[1].events.at(-1).reason).toBe("تعداد قطعات بررسی شد");
      await page.goto("http://atlas.test/unit");await page.addScriptTag({path:bundle});
      await second.locator("summary").first().click();
      await expect(second).not.toContainText("تأیید سریال برای آزمون");
      await expect(second.getByText(/تأییدکننده: مدیر تولید/)).toBeVisible();
      const partsLink=second.getByRole("link",{name:"مشاهده و ویرایش",exact:true});
      await expect(partsLink).toHaveAttribute("href","/units/unit?tab=parts");
      await expect(partsLink).toHaveAttribute("data-compact","true");
      await expect(second.getByRole("button",{name:"ویرایش مرحله"})).toHaveCount(0);
      await first.locator("summary").first().click();
      await first.getByRole("button",{name:"ویرایش مرحله"}).click();
      await expect.poll(()=>data.runs[0].steps[0].attempt).toBe(2);
      expect(data.runs[0].steps[1].status).toBe("APPROVED");
    }
    data.runs[0].steps[1].events.unshift({id:"sub567",action:"SUBMIT",after:{attempt:1},createdAt:"2026-11-27T11:00:00Z",createdBy:{displayName:"کارشناس"}});
    await page.goto("http://atlas.test/history");await page.addScriptTag({path:bundle});
    await expect(page.getByRole("heading",{name:/مستندات مراحل تولید/})).toBeVisible();
    await expect(page.getByRole("navigation",{name:"صفحه‌بندی جدول"})).toBeVisible();
    await page.getByRole("combobox",{name:"فیلتر مرحله"}).click();
    await page.getByRole("option",{name:definitions[1].title,exact:true}).click();
    await expect(page.locator("tbody tr")).toHaveCount(5);
    await expect(page.getByText("REQ123",{exact:true})).toHaveCount(2);
    await expect(page.getByText("SUB567",{exact:true})).toHaveCount(2);
    const batch=page.locator("tbody tr").filter({hasText:"افزودن قطعه"});
    await expect(batch).toHaveCount(1);
    for(const serial of ["SN1","SN2","SN3"])await expect(batch).toContainText(serial);
    await expect(batch.getByText("افزایش حافظه")).toHaveCount(1);
    await expect(page.locator("tbody")).not.toContainText("پیش‌نویس");
    await expect(page.getByText("افزودن شاسی",{exact:true})).toHaveCount(1);
    await expect(page.locator("tbody td").filter({hasText:"مدل شاسی صحیح نیست"})).toHaveCSS("direction","rtl");
    await expect(page.locator("tbody")).toContainText("تعداد قطعات بررسی شد");
    await expect(page.getByText("تأیید مرحله",{exact:true})).toHaveClass(/emerald/);
    await expect(page.getByText("رد تغییر LOM",{exact:true})).toHaveClass(/rose/);
    await page.getByRole("button",{name:"همه مراحل",exact:true}).click();
    await page.getByRole("button",{name:definitions[1].title,exact:true}).first().click();
    await expect(page.locator("tbody")).not.toContainText("تغییر وضعیت");
    await page.goto("http://atlas.test/mail");await page.addScriptTag({path:bundle});
    const trash=page.getByRole("button",{name:/^حذف قطعات/}).first();
    await trash.click();
    await page.getByRole("button",{name:"انصراف"}).click();
    expect(deletions).toHaveLength(0);
    await trash.click();
    await page.getByRole("button",{name:"تأیید",exact:true}).click();
    await expect(page.locator("article")).toHaveCount(2);
    await page.getByLabel("انتخاب همه در این صفحه").check();
    await page.getByRole("button",{name:/حذف انتخاب‌شده‌ها/}).click();
    await page.getByRole("button",{name:"تأیید",exact:true}).click();
    await expect(page.locator("article")).toHaveCount(0);
    expect(deletions).toEqual([["a"],["b","c"]]);
    await page.goto("http://atlas.test/templates"); await page.addScriptTag({ path: bundle }); const stages = page.locator('details[name="template-stage"]'); await expect(stages).toHaveCount(definitions.length); await expect(stages.locator("summary").first()).toBeVisible(); await expect(page.locator('details[name="template-stage"][open]')).toHaveCount(0); await stages.nth(1).locator("summary").click(); await stages.first().locator("summary").click(); await expect(page.locator('details[name="template-stage"][open]')).toHaveCount(1); await page.getByLabel("عنوان مرحله 1", { exact: true }).fill("دریافت سفارش اصلاح‌شده"); await page.getByLabel("دلیل انتشار نسخه قالب", { exact: true }).fill("بازنگری مراحل مدل تولید"); await page.getByRole("button", { name: "انتشار نسخه جدید قالب", exact: true }).click(); await expect(page.getByRole("status")).toContainText("نسخه جدید قالب منتشر شد"); expect(templateWrites).toBe(1);
    await page.getByLabel("دامنه قالب مراحل").click();
    await page.getByRole("option",{name:/SAB-QA/}).click();
    await stages.nth(1).locator("summary").click();
    await stages.nth(1).getByLabel("مرحله الزامی").uncheck();
    await stages.nth(1).getByLabel("پیش‌نیاز دارد").uncheck();
    await stages.nth(1).getByRole("button",{name:"بالاتر"}).click();
    await expect(stages.first().getByLabel("مرحله الزامی")).not.toBeChecked();

    await stages.first().getByRole("button",{name:"حذف مرحله"}).click();
    await page.getByRole("dialog",{name:"تأیید عملیات"}).getByRole("button",{name:"تأیید",exact:true}).click();
    await expect(stages).toHaveCount(2);

    await page.getByRole("radio",{name:/شروع از ابتدا/}).click();
    await page.getByRole("dialog",{name:"تأیید عملیات"}).getByRole("button",{name:"تأیید",exact:true}).click();
    await expect(stages).toHaveCount(0);
    const addStage = page.getByRole("button",{name:"افزودن مرحله",exact:true});
    await addStage.click();
    const initial = stages.first();
    await initial.getByLabel("عنوان مرحله 1",{exact:true}).fill("آماده‌سازی");
    await initial.getByLabel("مرحله الزامی").uncheck();
    await initial.getByLabel("نیاز به تأیید مرحله").uncheck();
    await expect(initial.getByRole("group",{name:"نقش‌های مجاز تأیید"})).toHaveCount(0);
    await initial.getByRole("group",{name:"نقش‌های مجاز اجرا"}).getByLabel("مدیر",{exact:true}).check();
    await addStage.click();
    const custom = stages.nth(1);
    await custom.getByLabel("عنوان مرحله 2",{exact:true}).fill("تست دیسک");
    await custom.getByLabel("بارگذاری فایل",{exact:true}).check();
    await custom.getByLabel("عنوان فایل").fill("گزارش دیسک");
    await custom.getByLabel("ثبت توضیحات").check();
    await custom.getByLabel("چک‌لیست دارد").check();
    await custom.getByRole("combobox",{name:/چک‌لیست مرحله/}).click();
    await page.getByRole("option",{name:/کنترل نصب/}).click();
    await custom.getByRole("group",{name:"نقش‌های مجاز اجرا"}).getByLabel("تولید").check();
    await custom.getByRole("group",{name:"نقش‌های مجاز تأیید"}).getByLabel("مدیر",{exact:true}).check();
    await custom.getByLabel("بارگذاری فایل الزامی است").check();
    await custom.getByLabel("توضیح الزامی").check();
    await custom.getByLabel("پیش‌نیاز دارد").check();
    await custom.getByLabel("آماده‌سازی").check();
    await page.getByLabel("دلیل انتشار نسخه قالب").fill("آزمون تولید");
    await page.getByRole("button",{name:"انتشار نسخه جدید قالب"}).click();
    await expect(page.getByRole("status")).toContainText("نسخه جدید قالب منتشر شد");
    expect(templateWrites).toBe(2);
    await page.goto("http://atlas.test/"); await page.addScriptTag({ path: bundle }); await expect(page.getByRole("heading", { name: "داشبورد", exact: true })).toBeVisible(); await expect(page.getByText("هنوز دستگاهی ثبت نشده است.", { exact: true })).toBeVisible(); expect(errors).toEqual([]);
    console.log(`${name}: direct completion, next stage, template version and empty dashboard passed`);
  } catch (error) { console.log(JSON.stringify({ errors, body: (await page.locator("body").innerText()).slice(0, 7000) })); throw error; } finally { release(); await context.close(); }
} } finally { await browser.close(); }
