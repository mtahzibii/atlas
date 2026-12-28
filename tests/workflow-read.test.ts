import { expect,it,vi } from "vitest";
import {getDb} from "@/lib/db";
import {unitWorkflow} from "@/modules/workflow/service";
vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({id:"qa",roleCodes:[],permissions:[]})}));
it.runIf(process.env.ATLAS_READ_WORKFLOWS==="1")("loads each current workflow with the current production order",async()=>{
 const db=getDb();
 const units=await db.productionUnit.findMany({where:{workflows:{some:{}}},select:{id:true,orderId:true,currentOrderId:true}});
 expect(units.length).toBeGreaterThan(0);
 for(const u of units){
   const data=await unitWorkflow(u.id);
   expect(data.unit.order.id).toBe(u.currentOrderId??u.orderId);
   expect(data.unit.order).toHaveProperty("productionNumber");
   expect(data.runs.length).toBeGreaterThan(0);
 }
 console.log("Verified workflows:",units.length);
},120000);
import { GET } from "@/app/api/workflow/[[...path]]/route";

it.runIf(process.env.ATLAS_READ_WORKFLOWS==="1" && process.env.ATLAS_WORKFLOW_UI==="1")("renders the workflow API response in Chrome",async()=>{
 const {chromium}=await import("@playwright/test");
 const {buildSync}=await import("esbuild");
 const code=buildSync({stdin:{contents:`import {createRoot} from "react-dom/client";
 import {UnitWorkflowPanel} from "./src/modules/workflow/unit-workflow";
 createRoot(document.querySelector("#app")).render(<UnitWorkflowPanel unitId={location.pathname.slice(1)}/>);`,
 loader:"tsx",resolveDir:process.cwd()},jsx:"automatic",bundle:true,write:false,define:{"process.env":"{}","process.env.NODE_ENV":'"production"'}}).outputFiles[0].text;
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try {
  for(const sort of ["asc","desc"] as const){
   const u=await getDb().productionUnit.findFirstOrThrow({where:{workflows:{some:{}}},orderBy:{identifierSequence:sort},select:{id:true}});
   const url="http://localhost/api/workflow/units/"+u.id;
   const response=await GET(new Request(url),{params:Promise.resolve({path:["units",u.id]})});
   expect(response.status).toBe(200);
   const payload=await response.json();
   const page=await browser.newPage();
   const errors:string[]=[];
   page.on("pageerror",e=>{console.log("browser error",e.message.slice(0,200));errors.push(e.message)});
   await page.route("**/*",route=>{
    const req=route.request();
    if(req.url()===url && req.method()==="GET")return route.fulfill({json:payload});
    if(req.url()==="http://localhost/"+u.id)return route.fulfill({contentType:"text/html",body:'<main id="app" dir="rtl"></main>'});
    return route.abort();
   });
   await page.goto("http://localhost/"+u.id);
   await page.addScriptTag({content:code});
   const stages=page.locator("details[id^=stage-]");
   await stages.first().waitFor({timeout:10000});
   expect(await stages.count()).toBe(payload.runs[0].steps.length);
   await stages.first().locator("summary").first().click();
   expect(await page.getByRole("alert").count()).toBe(0);
   expect(errors).toEqual([]);
   console.log("Rendered stages:",await stages.count());
   await page.close();
  }
 }finally{await browser.close()}
},90000);
