// Standalone component smoke test. All API requests are simulated in the browser.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {build}=require("esbuild");
async function run(){
 const result=await build({stdin:{contents:`
   import {createRoot} from "react-dom/client";
   import {SerialRegistration} from "./src/modules/assembly/serial-registration";
   createRoot(document.querySelector("main")).render(<SerialRegistration unitId="example"/>);`,
   loader:"tsx",resolveDir:process.cwd()},jsx:"automatic",bundle:true,write:false,platform:"browser",define:{"process.env.NODE_ENV":'"production"'}});
 const browser=await chromium.launch({channel:process.env.ATLAS_BROWSER_CHANNEL||"chrome",headless:true});
 try{
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror",e=>console.error(e.message));
  let saved,dual=true;
  const row={key:"cpu",categoryId:"cpu",categoryName:"CPU",partModelId:"x",partNumber:"CPU-1",quantity:4,serialPolicy:"REQUIRED",alternativeIds:[]};
  await page.route("**/*",route=>{
    const req=route.request(),url=req.url();
    if(req.isNavigationRequest())return route.fulfill({contentType:"text/html",body:"<main></main>"});

    if(url.endsWith("/install")){saved=req.postDataJSON();return route.fulfill({json:{}})}
    if(url.endsWith("/check"))return route.fulfill({json:{matches:[]}});
    if(url.includes("/workflow/"))return route.fulfill({json:{runs:[]}});
    return route.fulfill({json:{unit:{dual,revision:0,status:"WAITING"},plan:{rows:[row,{...row,key:"base",quantity:1}]},components:[],changes:[],canManage:true,canApprove:true,categories:[{id:"cpu",name:"CPU"}],models:[{id:"x",categoryId:"cpu"}]}});
  });
  async function mount(){await page.goto("http://atlas.test/");await page.addScriptTag({content:result.outputFiles[0].text})}
  await mount();
  const button=name=>page.getByRole("button",{name});
  const inputs=page.locator("tbody input");
  await button(/Node A/).waitFor();
  assert.equal(await inputs.count(),0);
  await button(/Node A/).click();
  assert.equal(await inputs.count(),2);
  await button(/Node B/).click();
  assert.equal(await inputs.count(),2);
  await inputs.first().fill("B-1");
  await inputs.first().press("Enter");
  assert(await inputs.last().evaluate(el=>el===document.activeElement));
  await inputs.last().fill("B-2");
  await button(/ادامه با/).click();
  assert.equal(await inputs.first().inputValue(),"");
  await inputs.first().fill("B-1");
  await inputs.last().fill("A-2");
  await page.getByText("سریال تکراری است",{exact:true}).waitFor();
  await inputs.first().fill("A-1");
  await page.locator('[aria-pressed]').filter({hasText:"Node B"}).click();
  assert.equal(await inputs.first().inputValue(),"B-1");
  await button(/ادامه با/).click();
  assert.equal(await inputs.count(),1);
  await inputs.first().fill("BASE");
  await button(/ثبت نهایی همه قطعات/).click();
  await page.getByText("قطعات ثبت شدند.",{exact:true}).first().waitFor();
  assert.deepEqual(saved.entries.map(e=>[e.slot,e.node,e.serial]),[[0,"A","A-1"],[1,"B","B-1"],[2,"A","A-2"],[3,"B","B-2"],[0,"shared","BASE"]]);
  await mount();
  const selectNode=async name=>page.locator('button[aria-pressed]').filter({hasText:name}).click();
  await selectNode("Node B");
  await inputs.first().fill("KEEP-B1");
  await inputs.last().fill("KEEP-B2");
  await selectNode("Node A");
  assert.equal(await button(/افزودن یا حذف قطعه|شخصی‌سازی/).count(),0);
  assert.equal(await page.getByRole("combobox").count(),0);
  assert.deepEqual(await page.locator("tbody tr td:first-child bdi").allTextContents(),["CPU-1","CPU-2"]);
  await selectNode("Node B");
  assert.equal(await inputs.last().inputValue(),"KEEP-B2");
  dual=false;await mount();await inputs.first().waitFor();
  assert.equal(await inputs.count(),5);
  assert.equal(await button(/Node A/).count(),0);
  console.log("Node selection, scan navigation, drafts, duplicate guard, final payload and single-node form passed");
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
