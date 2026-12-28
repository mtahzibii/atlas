import {expect,it,vi} from "vitest";
import {partsAccess} from "@/modules/assembly/review-policy";
import type {StepDefinition} from "@/modules/workflow/policy";
import {getDb} from "@/lib/db";
import type {Prisma} from "@/generated/prisma/client";
import {createOrderInTransaction,productionOptions,previewOrder} from "@/modules/production/service";
import {createOrderSchema} from "@/modules/production/policy";
import {install,changeComponent,decidePlan} from "@/modules/assembly/service";
import {setAuditActor} from "@/modules/audit/service";

const stage={approverRoles:["MANAGER","HARDWARE"]} as StepDefinition;
it("restricts approvals to configured roles and direct signing to authorized managers",()=>{
  const access=(role:string,permissions:string[])=>partsAccess({roleCodes:[role],permissions},stage);
  expect(access("MANAGER",["parts.approve"])).toEqual({direct:true,review:true});
  expect(access("MANAGER",[]).direct).toBe(false);
  expect(access("HARDWARE",["workflow.approve"])).toEqual({direct:false,review:true});
  expect(access("SOFTWARE",["parts.approve","workflow.approve"]).review).toBe(false);
  expect(partsAccess({roleCodes:["MANAGER"],permissions:["parts.approve"]},{...stage,approverRoles:["HARDWARE"]}).direct).toBe(false);
});

vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({
  ...await getDb().user.findUniqueOrThrow({where:{username:"admin"},select:{id:true}}),
  roleCodes:["ADMIN"],permissions:["workflow.execute","production.manage"]
})}));
let transaction:Prisma.TransactionClient, actorId:string;
vi.mock("@/modules/production/service",async importOriginal=>({
  ...await importOriginal<typeof import("@/modules/production/service")>(),
  productionMutation:async (permission:string,work:(tx:Prisma.TransactionClient,id:string)=>Promise<unknown>)=>{
    expect(permission).toBe("parts.proposal");
    await setAuditActor(transaction,actorId);
    return work(transaction,actorId);
  }
}));
it.skipIf(process.env.ATLAS_PARTS_ROLLBACK_TEST!=="1")("checks parts approval and direct changes inside a rolled-back transaction",async()=>{
  const db=getDb(),rollback=new Error("rollback-only");
  const opts=await productionOptions();
  const productModelId=opts.products.find(p=>p.partNumber==="PBH-B100")!.id;
  const purposeId=opts.purposes.find(p=>p.code==="PREPRODUCTION")!.id;
  const bomVersionId=opts.boms.find(b=>b.productModelId===productModelId&&b.version===2)!.id;
  const order={purposeId,lines:[{productModelId,bomVersionId}]};
  const preview=await previewOrder(order);
  try{
    await db.$transaction(async tx=>{
      transaction=tx;
      const users=await tx.user.findMany({where:{active:true},include:{roles:{include:{role:true}}}});
      const manager=users.find(u=>u.roles.some(r=>r.role.code==="MANAGER"))!;
      const other=users.find(u=>u.roles.some(r=>r.role.code==="HARDWARE")&&u.id!==manager.id)!;
      const admin=users.find(u=>u.username==="admin")!;
      const created=await createOrderInTransaction(tx,admin.id,createOrderSchema.parse({order,expectedIdentifiers:[preview.units[0].identifier],confirmIdentifiers:true}));
      const unitId=created.units[0].id;
      const revision=async()=> (await tx.productionUnit.findUniqueOrThrow({where:{id:unitId}})).revision;
      const rows=(await tx.bomVersion.findUniqueOrThrow({where:{id:bomVersionId}})).rows as {partModelId:string;serialPolicy:string}[];
      const i=rows.findIndex(r=>r.partModelId&&r.serialPolicy==="REQUIRED");
      expect(i).toBeGreaterThanOrEqual(0);
      const partModelId=rows[i].partModelId;
      actorId=other.id;
      const entry={rowKey:"bom-"+i,slot:0,partModelId,serial:"QA-"+crypto.randomUUID()};
      await install(unitId,{expectedRevision:await revision(),entries:[entry]});
      const active=()=>tx.unitComponent.findFirstOrThrow({where:{unitId,removedAt:null}});
      const original=await active();
      const correct=async(managerApproval:boolean)=>changeComponent(original.id,{expectedRevision:await revision(),action:"CORRECT",reasonCode:"SCAN_CORRECTION",reason:"rollback test",serial:"QA-"+crypto.randomUUID(),partModelId,managerApproval});
      await expect(correct(true)).rejects.toThrow(/مدیر|مجاز/);
      await correct(false);
      const replacement=await active();
      expect(replacement.replacesId).toBe(original.id);
      expect(await tx.unitPartsChange.count({where:{unitId,status:"PENDING"}})).toBe(0);
      const remove=async()=>changeComponent(replacement.id,{expectedRevision:await revision(),action:"REMOVE",reasonCode:"OTHER",reason:"rollback removal",disposition:"FREE"});
      const decide=async (decision:string)=>{
        const pending=await tx.unitPartsChange.findFirstOrThrow({where:{unitId,status:"PENDING"}});
        return decidePlan(pending.id,{decision,expectedRevision:await revision(),note:"test approval"});
      };
      await expect(remove()).resolves.toMatchObject({pending:true});
      await expect(decide("APPROVE")).rejects.toThrow(/مجاز/);
      actorId=manager.id;
      await decide("REJECT");
      expect((await active()).id).toBe(replacement.id);
      actorId=other.id;
      await expect(remove()).resolves.toMatchObject({pending:true});
      actorId=manager.id;
      await decide("APPROVE");
      expect((await tx.unitComponent.findUniqueOrThrow({where:{id:replacement.id}})).removedAt).not.toBeNull();
      throw rollback;
    },{timeout:30000});
    throw Error("rollback expected");
  }catch(e){if(e!==rollback)throw e;}
},40000);
