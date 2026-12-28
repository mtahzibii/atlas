import {it,expect,vi} from "vitest";
import {getDb} from "@/lib/db";
import {convertDevice} from "@/modules/admin/device-workflows";
import {productionOptions,previewOrder,createOrderInTransaction} from "@/modules/production/service";
import {createOrderSchema} from "@/modules/production/policy";
import {removalInTransaction} from "@/modules/production/removal";

vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({
  ...await getDb().user.findUniqueOrThrow({where:{username:"admin"},select:{id:true}}),
  roleCodes:["ADMIN"],permissions:["workflow.execute","production.manage"]
})}));
const test=it.runIf(process.env.ATLAS_UPGRADE_TEST==="1");
const rollback=new Error("rollback");

test("reuses the highest removed number, selects both editions and preserves old rows",async()=>{
  const db=getDb(),opts=await productionOptions();
  const admin=await db.user.findUniqueOrThrow({where:{username:"admin"}});
  const max=(await db.productionUnit.aggregate({_max:{identifierSequence:true}}))._max.identifierSequence!;
  expect(opts.nextProductionId).toBe(max+1);
  const productModelId=opts.products.find(p=>p.partNumber==="PBH-B100")!.id;
  const purposeId=opts.purposes.find(p=>p.code==="PREPRODUCTION")!.id;
  const draft=(version:number)=>({purposeId,lines:[{productModelId,bomVersionId:opts.boms.find(b=>b.productModelId===productModelId&&b.version===version)!.id}]});
  const preview=await previewOrder(draft(2));
  expect(preview.units[0].sequence).toBe(max+1);
  console.log("suggestion",max+1,preview.order.number);
  await expect(db.$transaction(async tx=>{
    const create=(version:number)=>createOrderInTransaction(tx,admin.id,createOrderSchema.parse({order:draft(version),expectedIdentifiers:[preview.units[0].identifier],confirmIdentifiers:true}));
    const first=await create(2);
    const target={kind:"orders" as const,id:first.id};
    const impact=await removalInTransaction(tx,admin.id,target);
    await removalInTransaction(tx,admin.id,{...target,confirmation:impact.token});
    const second=await create(1);
    expect(second.number).toBe(first.number);
    expect((await tx.productionUnit.findUniqueOrThrow({where:{id:second.units[0].id},include:{bomVersion:true}})).bomVersion.version).toBe(1);
    throw rollback;
  },{timeout:30000})).rejects.toBe(rollback);
},45000);

test("only an admin can start one fresh workflow and keep the imported steps",async()=>{
  const db=getDb(),admin=await db.user.findUniqueOrThrow({where:{username:"admin"}});
  await expect(db.$transaction(async tx=>{
    const unit=await tx.productionUnit.findFirstOrThrow({where:{status:"DELIVERED",productSnapshot:{path:["legacy"],equals:true},workflows:{none:{cycle:{gt:1}}}}});
    const target={id:unit.id,revision:unit.revision};
    await expect(convertDevice(tx,"not-admin",target)).rejects.toMatchObject({status:403});
    await convertDevice(tx,admin.id,target);
    const current=await tx.productionUnit.findUniqueOrThrow({where:{id:unit.id},include:{workflows:{orderBy:{cycle:"asc"},include:{steps:{include:{checklistBinding:true}}}}}});
    expect(current.status).toBe("WAITING");
    expect(current.workflows).toHaveLength(2);
    expect(current.workflows[0].steps.every(s=>s.completionMode==="HISTORICAL")).toBe(true);
    expect(current.workflows[1].steps.every(s=>s.status==="NOT_STARTED")).toBe(true);
    expect(current.workflows[1].steps.some(s=>s.checklistBinding)).toBe(true);
    await expect(convertDevice(tx,admin.id,{...target,revision:current.revision})).rejects.toMatchObject({status:409});
    throw rollback;
  },{timeout:30000})).rejects.toBe(rollback);
},45000);
