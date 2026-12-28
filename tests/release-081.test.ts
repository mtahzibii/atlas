import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { embeddedPrisma } from "./helpers/embedded-prisma";
const state = vi.hoisted(() => ({ db: null as ReturnType<typeof embeddedPrisma> | null, actor: "", permissions: ["catalog.manage","production.manage","workflow.execute","workflow.approve","workflow.control","parts.manage"] }));
vi.mock("@/lib/db", () => ({ getDb: () => state.db! }));
vi.mock("@/modules/auth/service", () => ({ requireActor: async () => ({ id: state.actor, permissions: state.permissions, roleCodes: ["ADMIN"] }) }));
import { saveCategory, saveCustomer, savePart, saveProduct, saveBom } from "../src/modules/catalog/service";
import { createOrder, previewOrder, unitDetail } from "../src/modules/production/service";
import { approveSelected, act, dashboard, unitWorkflow } from "../src/modules/workflow/service";
import { changeComponent, install, requestPlan, decidePlan } from "../src/modules/assembly/service";
import { saveAnswers } from "../src/modules/checklists/service";
import { exportProduction } from "../src/modules/production/export";
import {productionReport,exportReport} from "../src/modules/workflow/report-service";
import {reportPdf} from "../src/modules/workflow/report-pdf";
import ExcelJS from "exceljs";
import { defaultSteps } from "../src/modules/workflow/policy";
import { editDistance, searchScore } from "../src/lib/fuzzy";
const embedded = new PGlite();
beforeAll(async () => {
  for (const name of (await readdir("prisma/migrations")).filter(n=>/^\d/.test(n)).sort()) await embedded.exec(await readFile(`prisma/migrations/${name}/migration.sql`,"utf8"));
  state.db = embeddedPrisma(embedded); state.actor=randomUUID();
  await state.db.role.create({data:{code:"ADMIN",name:"Administrator",permissions:state.permissions}});
  await state.db.user.create({data:{id:state.actor,username:process.env.SEED_ADMIN_USERNAME ?? "admin",displayName:"Release admin",passwordHash:"test-only",roles:{create:{role:{connect:{code:"ADMIN"}}}}}});
},60000);
afterAll(async()=>{await state.db?.$disconnect();await embedded.close();});
describe("0.8.1 customer/device production flow on embedded PostgreSQL",()=>{
  it("normalizes customer lookup and tolerates three edits without selecting a different ID",()=>{
    expect(editDistance("امور مالیاتی بیرجند","امور مالیاتی بیرجند")).toBe(0);
    expect(editDistance("abcdefghi","axcyefghiZ")).toBe(3);
    expect(Number.isFinite(searchScore("abcdefghi","axcyefghiZ",3))).toBe(true);
    expect(searchScore("نام کاملاً متفاوت","شرکت داده",3)).toBe(Infinity);
    expect(Number.isFinite(searchScore("Supermicro 1200W Redundant Power Supply","supply 1200 super"))).toBe(true);
    expect(searchScore("Supermicro 1200W Redundant Power Supply","supply 800")).toBe(Infinity);
    expect(searchScore("كيان ۱۲۳","کیان 123",3)).toBe(0);
  });
  it("assigns immutable customer codes and only allows registered customers; appends devices with new IDs and preserves standard LOM",async()=>{
    const customer=await saveCustomer({name:"مشتری اصلاحات",code:"MANUAL",abbreviation:"M",address:"تهران",activity:"فناوری",website:"https://example.com"});
    expect(customer.code).toMatch(/^CUST-\d+$/);expect(customer.code).not.toBe("MANUAL");
    await expect(saveCustomer({...customer,logoData:"data:image/png;base64,PHN2Zy8+"},customer.id)).rejects.toThrow(/لوگو/);
    await expect(state.db!.customer.update({where:{id:customer.id},data:{code:"MANUAL"}})).rejects.toThrow();
    const category=await saveCategory({name:"Release CPU",serialPolicy:"OPTIONAL",requiresTest:false});
    const a=await savePart({categoryId:category.id,name:"CPU A",partNumber:"R081-CPU-A"}), b=await savePart({categoryId:category.id,name:"CPU B",partNumber:"R081-CPU-B"});
    const partUpdate = { categoryId: category.id, partNumber: a.partNumber, name: a.name };
    expect(await savePart({ ...partUpdate, companyCode: "  001-hpds  " }, a.id)).toMatchObject({ companyCode: "001-HPDS" });
    expect(await savePart(partUpdate, a.id)).toMatchObject({ companyCode: "001-HPDS" });
    await expect(savePart({ ...partUpdate, partNumber: b.partNumber, companyCode: "001-hpds" }, b.id)).rejects.toMatchObject({ status: 409 });
    const product=await saveProduct({partNumber:"PBH-R081",name:"Release model",family:"SAB-HB",unitType:"DPE",chassisBrand:"SuperMicro"});
    const rows=[{categoryId:category.id,partModelId:a.id,quantity:1,variable:false,optional:false,alternativeIds:[],notes:""}];
    const bom=await saveBom({productModelId:product.id,expectedLatestVersion:0,reason:"Initial release LOM",rows});
    await state.db!.checklistTemplate.create({data:{code:"HW_INSTALL",scopeKey:"DEFAULT",version:100,title:"Release checklist",reason:"Release direct checklist",sections:[{id:"one",title:"Checks",items:[{id:"check",text:"Hardware checked",kind:"CHECK",required:true}]}]}});
    await state.db!.checklistTemplate.create({data:{code:"FINAL",scopeKey:"DEFAULT",version:100,title:"Release final checklist",reason:"Release final checklist",sections:[{id:"one",title:"Final",items:[{id:"final",text:"Final check",kind:"CHECK",required:true}]}]}});
    await state.db!.workflowTemplate.create({data:{scopeKey:`MODEL:${product.id}`,version:1,reason:"Scoped release flow",steps:JSON.parse(JSON.stringify(defaultSteps.filter(s=>["ORDER","PARTS","HW_INSTALL","FINAL"].includes(s.key)).map(s=>s.key==="FINAL"?{...s,dependencies:["ORDER","PARTS","HW_INSTALL"]}:s)))}});
    const purpose=await state.db!.productionPurpose.create({data:{code:"CUSTOMER_ORDER",name:"سفارش مشتری",requiresCustomer:true}});
    const line={productModelId:product.id,bomVersionId:bom.id};
    await expect(previewOrder({purposeId:purpose.id,customerName:"نام ثبت‌نشده",lines:[line]})).rejects.toThrow(/کاتالوگ/);
    const draft={purposeId:purpose.id,customerId:customer.id,lines:[{...line,customRows:[{...rows[0],partModelId:b.id,quantity:2}]},line]};
    await expect(previewOrder({...draft,lines:[{...line,customRows:[{...rows[0],optional:false,quantity:0}]}]})).rejects.toThrow();
    const preview=await previewOrder(draft);expect(preview.units).toHaveLength(2);expect(preview.lines[0].bom.customized).toBe(false);expect(preview.lines[0].bom.rows[0].partNumber).toBe(b.partNumber);
    const result=await createOrder({order:draft,expectedIdentifiers:preview.units.map(u=>u.identifier),confirmIdentifiers:true,acknowledgeGaps:true});
    const saved=await state.db!.productionOrder.findUniqueOrThrow({where:{id:result.id},include:{units:{include:{bomVersion:true}}}});
    expect(new Set(saved.units.map(u=>u.identifier)).size).toBe(2);expect(saved.customerId).toBe(customer.id);
    expect(saved.units.every(u=>u.bomVersion.id===bom.id)).toBe(true);
    expect(saved.units.map(u=>u.productSnapshot)).toContainEqual(expect.objectContaining({orderParts:expect.arrayContaining([expect.objectContaining({partModelId:b.id,quantity:2})])}));
    expect((await state.db!.bomVersion.findUniqueOrThrow({where:{id:bom.id}})).rows).toMatchObject([{partModelId:a.id,quantity:1}]);
    const append={existingOrderId:result.id,expectedOrderRevision:saved.revision,purposeId:purpose.id,customerId:customer.id,lines:[line]};
    const next=await previewOrder(append);await createOrder({order:append,expectedIdentifiers:next.units.map(u=>u.identifier),confirmIdentifiers:true,acknowledgeGaps:true});
    expect(await state.db!.productionUnit.count({where:{orderId:result.id}})).toBe(3);
    await expect(createOrder({order:append,expectedIdentifiers:next.units.map(u=>u.identifier),confirmIdentifiers:true,acknowledgeGaps:true})).rejects.toThrow(/تغییر/);
    const unit=saved.units.find(u=>Object.hasOwn(u.productSnapshot as object,"orderParts"))!, flow=await unitWorkflow(unit.id), first=flow.runs[0].steps[0];
    const command=async(action:string,key="ORDER",target=unit.id)=>{const d=await unitWorkflow(target),s=d.runs[0].steps.find(s=>s.key===key)!;return act(s.id,{action,expectedRevision:s.revision,expectedUnitRevision:d.unit.revision,reason:"Release direct completion",notes:""});};
    await state.db!.role.create({data:{code:"MANAGER",name:"QA reviewer",permissions:["workflow.approve"]}});
    const reviewer=await state.db!.user.create({data:{username:"reviewer_qa",displayName:"Manager QA",passwordHash:"test-only",roles:{create:{role:{connect:{code:"MANAGER"}}}}}});
    async function approve(key:string,target=unit.id){
      const operator=state.actor;
      try{state.actor=reviewer.id;await command("APPROVE",key,target);} finally{state.actor=operator;}
    }
    await command("START");await command("COMPLETE");
    await state.db!.productionOrderFile.create({data:{id:randomUUID(),orderId:result.id,version:1,name:"order.pdf",size:10,mimeType:"application/pdf",sha256:"a".repeat(64),createdById:state.actor}});
    const done=await state.db!.workflowStep.findUniqueOrThrow({where:{id:first.id}});expect(done.status).toBe("APPROVED");expect(done.completionMode).toBe("DIRECT");expect(done.approvedById).toBe(null);
    expect(await state.db!.documentSubmission.count({where:{stepId:first.id}})).toBe(1);
    const partEntries=[0,1].map(slot=>({rowKey:"bom-0",slot,partModelId:b.id,serial:""}));
    const revision=(await unitWorkflow(unit.id)).unit.revision;
    await expect(install(unit.id,{expectedRevision:revision,entries:partEntries.slice(0,1),completeStage:true})).rejects.toThrow(/قطعات/);
    expect(await state.db!.unitComponent.count({where:{unitId:unit.id}})).toBe(0);
    expect((await unitWorkflow(unit.id)).runs[0].steps.find(s=>s.key==="PARTS")?.status).toBe("NOT_STARTED");
    await install(unit.id,{expectedRevision:revision,entries:partEntries,completeStage:true});
    expect((await unitWorkflow(unit.id)).runs[0].steps.find(s=>s.key==="PARTS")).toMatchObject({status:"PENDING_APPROVAL",completionMode:"REVIEW"});
    await approve("PARTS");
    expect((await unitWorkflow(unit.id)).runs[0].steps.find(s=>s.key==="PARTS")?.events.find(e=>e.action==="APPROVE")?.reason).toBe("Release direct completion");
    const revisionNow=async()=> (await unitWorkflow(unit.id)).unit.revision;
    const activeCount=()=>state.db!.unitComponent.count({where:{unitId:unit.id,removedAt:null}});
    const updatedRow={...rows[0],key:"bom-0",partModelId:b.id,quantity:1};
    const removalDraft=await requestPlan(unit.id,{expectedRevision:await revisionNow(),draft:true,rows:[updatedRow],reason:"Remove second slot"});
    expect(await install(unit.id,{draftId:removalDraft.id,entries:[],expectedRevision:await revisionNow()})).toMatchObject({pending:true});
    expect(await activeCount()).toBe(2);
    const change=await state.db!.unitPartsChange.findFirstOrThrow({where:{unitId:unit.id,status:"PENDING"}});
    const requester=state.actor;
    try{
      state.actor=reviewer.id;
      await decidePlan(change.id,{expectedRevision:await revisionNow(),decision:"APPROVE",note:"Removal approved"});
    }finally{state.actor=requester;}
    expect(await activeCount()).toBe(1);
    const history=(await unitDetail(unit.id)).events;
    expect(history.filter(e=>e.action==="PARTS_DRAFT")).toHaveLength(0);
    expect(history.filter(e=>e.action==="PARTS_PLAN_REQUESTED")).toHaveLength(1);
    expect(history.find(e=>e.action==="PARTS_PLAN_APPROVE")?.reason).toBe("Removal approved");
    const request=history.find(e=>e.action==="PARTS_PLAN_REQUESTED")!.after as {changeId:string};
    expect(request.changeId).toBeTruthy();
    expect(history.find(e=>e.action==="PARTS_PLAN_APPROVE")?.after).toMatchObject({changeId:request.changeId});
    expect(history.some(e=>e.action==="COMPONENT_REMOVED" && (e.after as {requestId?:string}).requestId===request.changeId)).toBe(true);
    const modelDraft=await requestPlan(unit.id,{expectedRevision:await revisionNow(),draft:true,rows:[{...updatedRow,partModelId:a.id}],reason:"Model correction"});
    expect(await install(unit.id,{draftId:modelDraft.id,entries:[{...partEntries[0],partModelId:a.id,serial:"R081-FIRST"}],expectedRevision:await revisionNow()})).toMatchObject({pending:false});
    expect(await activeCount()).toBe(1);
    expect(await state.db!.unitComponent.findFirst({where:{unitId:unit.id,removedAt:null}})).toMatchObject({partModelId:a.id});
    for(const serial of ["R081-SECOND","R081-THIRD"]){
      const installed=await state.db!.unitComponent.findFirstOrThrow({where:{unitId:unit.id,removedAt:null}});
      await changeComponent(installed.id,{expectedRevision:await revisionNow(),action:"CORRECT",partModelId:a.id,serial,reasonCode:"SCAN_CORRECTION",reason:"اصلاح سریال قطعه",disposition:"FREE"});
      expect(await activeCount()).toBe(1);
      expect(await state.db!.unitComponent.findFirst({where:{unitId:unit.id,removedAt:null}})).toMatchObject({snapshot:{serial}});
      expect(await state.db!.unitPartsChange.count({where:{unitId:unit.id,status:"PENDING"}})).toBe(0);
    }
    const hardware=(await unitWorkflow(unit.id)).runs[0].steps.find(s=>s.key==="HW_INSTALL")!;
    await command("START","HW_INSTALL");await expect(command("COMPLETE","HW_INSTALL")).rejects.toThrow();
    const current=await unitWorkflow(unit.id), step=current.runs[0].steps.find(s=>s.id===hardware.id)!,instance=await state.db!.checklistInstance.findFirstOrThrow({where:{binding:{stepId:step.id}}});
    await saveAnswers(instance.id,{expectedRevision:instance.revision,expectedStepRevision:step.revision,expectedUnitRevision:current.unit.revision,reason:"Completed checklist",answers:[{itemId:"check",state:"DONE",value:"",note:""}]});
    await expect(command("COMPLETE","HW_INSTALL")).rejects.toThrow();
    await command("SUBMIT","HW_INSTALL");const document=await state.db!.checklistDocument.findFirstOrThrow({where:{instanceId:instance.id}});
    expect(document.content).toMatchObject({approver:null,documentVersion:1});
    await expect(command("APPROVE","HW_INSTALL")).rejects.toThrow();
    // The operator may finish the next stage before review.
    await expect(state.db!.checklistInstance.update({where:{id:instance.id},data:{answers:[],revision:{increment:1}}})).rejects.toThrow();
    await command("START","FINAL");const finalData=await unitWorkflow(unit.id),finalStep=finalData.runs[0].steps.find(s=>s.key==="FINAL")!,finalInstance=await state.db!.checklistInstance.findFirstOrThrow({where:{binding:{stepId:finalStep.id}}});
    await saveAnswers(finalInstance.id,{expectedRevision:finalInstance.revision,expectedStepRevision:finalStep.revision,expectedUnitRevision:finalData.unit.revision,reason:"Final checklist done",answers:[{itemId:"final",state:"DONE",value:"",note:""}]});
    await command("SUBMIT","FINAL");expect((await unitWorkflow(unit.id)).unit.status).not.toBe("WAREHOUSE");
    const pending=await unitWorkflow(unit.id);
    const selection=pending.runs[0].steps.filter(s=>s.status==="PENDING_APPROVAL").map(s=>({id:s.id,unitId:unit.id,revision:pending.unit.revision,stepRevision:s.revision}));
    expect(selection).toHaveLength(2);
    await expect(approveSelected(selection)).rejects.toThrow();
    const operator=state.actor;
    try{
      state.actor=reviewer.id;
      expect(await approveSelected(selection)).toEqual({count:2});
    }finally{state.actor=operator;}
    expect((await unitWorkflow(unit.id)).unit.status).toBe("WAREHOUSE");
    const stats=await dashboard();expect(stats.totalDevices).toBeGreaterThanOrEqual(3);expect(stats.modelStats.find(m=>m.id===product.id)).toMatchObject({registered:3,produced:1});
    expect(stats.productionOrderCount).toBe(await state.db!.productionOrder.count());
    expect(stats.testedPartCount).toBe(await state.db!.testedPart.count());
    expect(stats.recentDevices.map(d=>d.id)).toContain(unit.id);
    expect(stats.recentDevices.length).toBeLessThanOrEqual(5);
    const report=await productionReport(new URLSearchParams());
    expect(report.rows.find(r=>r.label==="دستگاه تکمیل‌شده")?.value).toBeGreaterThanOrEqual(1);
    expect(report.rows.find(r=>r.section==="مدل تولیدشده"&&r.label.includes(product.partNumber))?.value).toBe(1);
    expect((await productionReport(new URLSearchParams({from:"1400/01/01",to:"1400/01/02"}))).rows.find(r=>r.label==="دستگاه ثبت‌شده")?.value).toBe(0);
    await expect(productionReport(new URLSearchParams({from:"1405/01/02",to:"1405/01/01"}))).rejects.toThrow();
    const reportBook=new ExcelJS.Workbook();await reportBook.xlsx.load(await (await exportReport(new URLSearchParams())).arrayBuffer() as unknown as Parameters<typeof reportBook.xlsx.load>[0]);expect(reportBook.worksheets[0].views[0].rightToLeft).toBe(true);expect(reportBook.worksheets[0].rowCount).toBe(report.rows.length+4);
    if(process.env.ATLAS_VERIFY_PDF==="1"){for(const kind of ["summary","orders","units","parts"]){const output=await reportPdf(new URLSearchParams({kind}));expect(output.headers.get("Content-Type")).toBe("application/pdf");expect(Buffer.from(await output.arrayBuffer()).subarray(0,5).toString()).toBe("%PDF-");}}
    for (const kind of ["orders","units"] as const) {
      const result=await exportProduction(kind,{customerId:customer.id});
      const book=new ExcelJS.Workbook();await book.xlsx.load(await result.arrayBuffer() as unknown as Parameters<typeof book.xlsx.load>[0]);
      expect(book.worksheets[0].rowCount).toBe(kind==="orders"?5:7);
      expect(book.worksheets[0].views[0].rightToLeft).toBe(true);
      if(kind==="orders")expect(book.worksheets[0].getCell("D5").value).toContain(product.partNumber);
    }
    // Existing pending attempts can be completed without rewriting their PDF.
    const legacy=saved.units.find(u=>u.id!==unit.id)!;
    await command("START","ORDER",legacy.id);await command("COMPLETE","ORDER",legacy.id);await command("START","PARTS",legacy.id);
    await install(legacy.id,{expectedRevision:(await unitWorkflow(legacy.id)).unit.revision,entries:[{rowKey:"bom-0",slot:0,partModelId:a.id,serial:""}]});await command("SUBMIT","PARTS",legacy.id);await approve("PARTS",legacy.id);await command("START","HW_INSTALL",legacy.id);
    const oldFlow=await unitWorkflow(legacy.id),oldStep=oldFlow.runs[0].steps.find(s=>s.key==="HW_INSTALL")!,oldInstance=await state.db!.checklistInstance.findFirstOrThrow({where:{binding:{stepId:oldStep.id}}});
    await saveAnswers(oldInstance.id,{expectedRevision:oldInstance.revision,expectedStepRevision:oldStep.revision,expectedUnitRevision:oldFlow.unit.revision,reason:"Legacy checklist",answers:[{itemId:"check",state:"DONE",value:"",note:""}]});
    await command("SUBMIT","HW_INSTALL",legacy.id);const oldPdf=await state.db!.checklistDocument.findFirstOrThrow({where:{instanceId:oldInstance.id,version:1}});
    await expect(command("COMPLETE","HW_INSTALL",legacy.id)).rejects.toThrow();await approve("HW_INSTALL",legacy.id);expect((await state.db!.checklistDocument.findUniqueOrThrow({where:{id:oldPdf.id}})).sha256).toBe(oldPdf.sha256);
    expect((await state.db!.checklistDocument.findFirstOrThrow({where:{instanceId:oldInstance.id,version:2}})).content).toMatchObject({approver:{id:reviewer.id,name:"Manager QA"}});
    const noReview=defaultSteps.filter(s=>["ORDER","PARTS","HW_INSTALL","FINAL"].includes(s.key)).map(s=>({
      ...s,approvalRequired:false,approverRoles:[],dependencies:s.key==="FINAL"?["HW_INSTALL"]:s.dependencies
    }));
    await state.db!.workflowTemplate.create({data:{scopeKey:"MODEL:"+product.id,version:2,reason:"Direct checklist",steps:JSON.parse(JSON.stringify(noReview))}});
    const fresh={...draft,lines:[line]}, ids=await previewOrder(fresh);
    const directOrder=await createOrder({order:fresh,expectedIdentifiers:ids.units.map(u=>u.identifier),confirmIdentifiers:true,acknowledgeGaps:true});
    const directId=directOrder.units[0].id;
    await state.db!.productionOrderFile.create({data:{id:randomUUID(),orderId:directOrder.id,version:1,name:"order.pdf",size:10,mimeType:"application/pdf",sha256:"a".repeat(64),createdById:state.actor}});
    await command("START","ORDER",directId);await command("COMPLETE","ORDER",directId);
    await install(directId,{expectedRevision:(await unitWorkflow(directId)).unit.revision,entries:[{rowKey:"bom-0",slot:0,partModelId:a.id,serial:""}],completeStage:true});
    await command("START","HW_INSTALL",directId);
    const directFlow=await unitWorkflow(directId),stage=directFlow.runs[0].steps.find(s=>s.key==="HW_INSTALL")!;
    const record=await state.db!.checklistInstance.findFirstOrThrow({where:{binding:{stepId:stage.id}}});
    await saveAnswers(record.id,{expectedRevision:record.revision,expectedStepRevision:stage.revision,expectedUnitRevision:directFlow.unit.revision,reason:"Direct checklist",answers:[{itemId:"check",state:"DONE",value:"",note:""}]});
    await command("COMPLETE","HW_INSTALL",directId);
    expect((await state.db!.checklistDocument.findFirstOrThrow({where:{instanceId:record.id}})).content).toMatchObject({completionMode:"DIRECT",approver:null});
    await command("START","FINAL",directId);
  },process.env.ATLAS_VERIFY_PDF==="1"?180000:60000);
});
