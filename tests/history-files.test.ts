import {it,expect,vi} from "vitest";
import {getDb} from "@/lib/db";
import {uploadOrderFile} from "@/modules/production/files";
import {uploadFile} from "@/modules/workflow/files";
import type {Prisma} from "@/generated/prisma/client";

vi.mock("@/modules/auth/service",()=>({requireActor:async()=>({
  ...await getDb().user.findUniqueOrThrow({where:{username:"admin"},select:{id:true}}),
  roleCodes:["ADMIN"], permissions:["workflow.execute","production.manage"]
})}));

// Exercise actual database guards. A deliberate rollback also invokes the upload cleanup path.
vi.mock("@/lib/db",async importOriginal=>{
  const real=await importOriginal<typeof import("@/lib/db")>();
  return {getDb:()=>new Proxy(real.getDb(),{get(db,key){
    if(key!=="$transaction")return Reflect.get(db,key);
    return (work:(tx:Prisma.TransactionClient)=>Promise<unknown>)=>db.$transaction(async tx=>{
      const result=await work(tx);
      if(result)throw new Error("verified upload then rolled back");
      return result;
    });
  }})};
});
it.runIf(process.env.ATLAS_HISTORY_TEST==="1")("uploads historical attachments without reopening completed stages",async()=>{
  const db=getDb();
  const unit=await db.productionUnit.findFirstOrThrow({where:{identifierSequence:{in:[589,598]},workflows:{none:{cycle:{gt:1}}}},orderBy:{identifierSequence:"desc"},include:{workflows:{include:{steps:true}}}});
  for(const key of ["ORDER","HW_INSTALL"]){
    const step=unit.workflows[0].steps.find(s=>s.key===key)!;
    const request=new Request("http://localhost/test",{method:"POST",headers:{
      "x-workflow-step-id":step.id,"x-step-revision":String(step.revision),"x-unit-revision":String(unit.revision),
      "x-file-name":"history-rollback-test.pdf","x-file-title":"Historical upload"
    },body:"%PDF-1.4\n%%EOF"});
    await expect(key==="ORDER"?uploadOrderFile(request,unit.orderId):uploadFile(request,step.id)).rejects.toThrow("verified upload then rolled back");
  }
},60000);
