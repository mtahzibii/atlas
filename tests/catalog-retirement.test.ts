import {describe,it,expect,vi} from "vitest";
import type {Prisma} from "@/generated/prisma/client";
import {retireCatalog,referencesPart,ensureAvailable} from "../src/modules/catalog/retirement";
function fixture(){
 const tx={
  systemSetting:{findUnique:vi.fn().mockResolvedValue(null),findMany:async()=>[],createMany:vi.fn()},
  partCategory:{findUnique:async()=>({name:"RAM"}),update:vi.fn()},
  partModel:{findUnique:async()=>({name:"Memory",partNumber:"XYZ"}),count:async()=>2,update:vi.fn()},
  partAlternative:{deleteMany:vi.fn()},
  bomVersion:{findMany:async()=>[{id:"old",version:1,productModel:{partNumber:"ABC"},rows:[{partModelId:"p"}]},{id:"new",version:2,productModel:{partNumber:"ABC"},rows:[{partModelId:"q"}]}]},
  productionUnit:{findMany:vi.fn().mockResolvedValue([{id:"device",identifierSequence:598}])},
  auditEvent:{create:vi.fn()},
 };
 return {tx,remove:(confirmation?:string,roles=["ADMIN"],category=false)=>retireCatalog(tx as unknown as Prisma.TransactionClient,"actor",roles,{kind:category?"categories":"parts",id:"p",confirmation})};
}
describe("catalog removal",()=>{
 it("checks admin on the server before reading data",async()=>{
  await expect(fixture().remove(undefined,["MANAGER"])).rejects.toMatchObject({status:403});
 });
 it("detects defaults and alternatives",()=>{
  expect(referencesPart([{alternativeIds:["p"]}],"p")).toBe(true);
  expect(referencesPart([{partModelId:"p1"}],"p")).toBe(false);
 });
 it("previews dependencies and preserves the newer unaffected version",async()=>{
  const {tx,remove}=fixture();const p=await remove();
  expect(p.devices).toEqual([598]);expect(p.versions).toEqual(["ABC · v1"]);
  expect(tx.partModel.update).not.toHaveBeenCalled();
  await remove(p.token);
  expect(tx.systemSetting.createMany.mock.calls[0][0].data.map((r:{key:string})=>r.key)).toEqual(["catalog.retired.parts.p","catalog.retired.boms.old"]);
  expect(tx.auditEvent.create).toHaveBeenCalledOnce();
 });
 it("blocks stale confirmations and non-empty categories",async()=>{
  const {tx,remove}=fixture();const p=await remove();tx.productionUnit.findMany.mockResolvedValue([]);
  await expect(remove(p.token)).rejects.toMatchObject({status:409});
  const c=await remove(undefined,["ADMIN"],true);
  await expect(remove(c.token,["ADMIN"],true)).rejects.toMatchObject({status:409});
  expect(tx.systemSetting.createMany).not.toHaveBeenCalled();
 });
 it("rejects a retired BOM for a new order",async()=>{
  const {tx}=fixture();tx.systemSetting.findUnique.mockResolvedValue({key:"catalog.retired.boms.b"});
  await expect(ensureAvailable(tx as unknown as Prisma.TransactionClient,"boms","b")).rejects.toMatchObject({status:409});
 });
});

it.runIf(process.env.ATLAS_CATALOG_ROLLBACK_TEST==="1")("retires used records without altering device history inside a rolled-back transaction",async()=>{
  const {getDb}=await import("@/lib/db");
  const db=getDb(),stop=new Error("rollback catalog QA");
  await expect(db.$transaction(async tx=>{
    const actor=await tx.user.findUniqueOrThrow({where:{username:"admin"}});
    const unit=await tx.productionUnit.findFirstOrThrow({where:{unitType:"DAE"},include:{bomVersion:true}});
    for(const input of [{kind:"boms",id:unit.bomVersionId},{kind:"products",id:unit.productModelId}] as const){
      const preview=await retireCatalog(tx,actor.id,["ADMIN"],input);
      expect(preview.devices).toContain(unit.identifierSequence);
      await retireCatalog(tx,actor.id,["ADMIN"],{...input,confirmation:preview.token});
      await expect(ensureAvailable(tx,input.kind,input.id)).rejects.toMatchObject({status:409});
      expect((await tx.productionUnit.findUniqueOrThrow({where:{id:unit.id},include:{bomVersion:true}})).bomVersion).toEqual(unit.bomVersion);
    }
    const part=await tx.partModel.findFirstOrThrow({where:{active:true}});
    const preview=await retireCatalog(tx,actor.id,["ADMIN"],{kind:"parts",id:part.id});
    await retireCatalog(tx,actor.id,["ADMIN"],{kind:"parts",id:part.id,confirmation:preview.token});
    expect((await tx.partModel.findUniqueOrThrow({where:{id:part.id}})).active).toBe(false);
    throw stop;
  },{timeout:30000})).rejects.toBe(stop);
},45000);
