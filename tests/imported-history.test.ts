import { expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { orderSchema } from "@/modules/production/policy";
import { unitDetail, productionOptions, previewOrder } from "@/modules/production/service";
import { dashboard, unitWorkflow, orderUploadStep, stepRecord } from "@/modules/workflow/service";

vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({
  ...await getDb().user.findUniqueOrThrow({where:{username:"admin"},select:{id:true}}),
  roleCodes:["ADMIN"], permissions:["workflow.execute","production.manage"]
})}));

it("keeps a numeric production ID for each line and rejects invalid IDs",()=>{
  const id="c213aa0c-6172-4c79-9271-d86658c2d505";
  const draft=(productionId:number)=>({purposeId:id,lines:[{productModelId:id,bomVersionId:id,productionId}]});
  expect(orderSchema.parse(draft(700)).lines[0].productionId).toBe(700);
  for(const n of [0,-5,2.1])expect(orderSchema.safeParse(draft(n)).success).toBe(false);
});

it.runIf(process.env.ATLAS_HISTORY_TEST==="1")("checks imported steps, attachment permissions and order preview without creating an order",async()=>{
  const db=getDb();
  const user=await db.user.findUniqueOrThrow({where:{username:"admin"}});
  const device=await db.productionUnit.findFirstOrThrow({where:{identifierSequence:{in:[589,598]},workflows:{none:{cycle:{gt:1}}}},orderBy:{identifierSequence:"desc"}});
  const detail=await unitDetail(device.id);
  expect(detail.productSnapshot.controllerModel).toBe("S3108L");
  expect(detail.completedAt?.toISOString().slice(0,10)).toBe(device.identifierSequence===598?"2026-07-17":"2026-11-30");
  const {runs,unit}=await unitWorkflow(device.id);
  const steps=runs[0].steps;
  expect(steps.every(s=>s.status==="APPROVED" && s.completionMode==="HISTORICAL")).toBe(true);
  await db.$transaction(async tx=>{
    const first=steps[0];
    await orderUploadStep(tx,user.id,first.id,first.revision,unit.revision);
    const stage=steps.find(s=>s.key==="HW_INSTALL")!;
    await stepRecord(tx,stage.id,stage.revision,unit.revision,false,true);
    await expect(stepRecord(tx,stage.id,stage.revision,unit.revision)).rejects.toThrow();
  });
  await dashboard();
  const options=await productionOptions();
  const next=options.nextProductionId;
  const purposeId=options.purposes.find(p=>p.code==="PREPRODUCTION")!.id;
  const bom=options.boms.find(b=>!b.customerId&&!b.orderReference&&options.products.some(p=>p.id===b.productModelId&&p.active&&p.unitType==="DPE"))!;
  const draft=(ids:number[])=>({purposeId,lines:ids.map(productionId=>({productionId,productModelId:bom.productModelId,bomVersionId:bom.id}))});
  expect((await previewOrder(draft([next+3,next]))).units.map(u=>u.sequence)).toEqual([next+3,next]);
  await expect(previewOrder(draft([device.identifierSequence]))).rejects.toThrow(/قبلاً/);
  await expect(previewOrder(draft([next,next]))).rejects.toThrow(/متفاوت/);
},60000);
