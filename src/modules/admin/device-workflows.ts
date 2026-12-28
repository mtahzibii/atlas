import {z} from "zod";
import type {Prisma} from "@/generated/prisma/client";
import {getDb} from "@/lib/db";
import {AppError} from "@/lib/http";
import { principalName } from "@/modules/auth/access";
import {transactionLock} from "@/lib/transaction-lock";
import {requireActor} from "@/modules/auth/service";
import {setAuditActor,audit} from "@/modules/audit/service";
import {recordEvent} from "@/modules/production/service";
import {createWorkflow} from "@/modules/workflow/provision";

async function admin(){
  const actor=await requireActor();
  if(!actor.roleCodes.includes("ADMIN"))throw new AppError("فقط ادمین سامانه مجاز است.",403);
  return actor.id;
}

export async function deviceWorkflows(){
  await admin();
  const units=await getDb().productionUnit.findMany({
    orderBy:{identifierSequence:"desc"},
    select:{id:true,identifierSequence:true,revision:true,productSnapshot:true,status:true,
      customer:{select:{name:true}},workflows:{orderBy:{cycle:"desc"},take:1,select:{cycle:true}}}
  });
  return units.map(u=>{
    const snapshot=u.productSnapshot as {partNumber:string;legacy?:boolean};
    const mode=!snapshot.legacy?"native":u.workflows[0]?.cycle===1?"legacy":"converted";
    return {id:u.id,number:u.identifierSequence,revision:u.revision,model:snapshot.partNumber,customer:u.customer?.name,
      mode,status:u.status,eligible:mode==="legacy"&&["DELIVERED","WAREHOUSE"].includes(u.status)};
  });
}

const selection=z.object({id:z.string().uuid(),revision:z.number().int().nonnegative()}).strict();

export async function convertDevice(tx:Prisma.TransactionClient,actorId:string,target:z.infer<typeof selection>){
  await transactionLock(tx,"atlas:admin-write");
  if(!await tx.user.count({where:{id:actorId,username:principalName(),active:true,roles:{some:{role:{code:"ADMIN"}}}}}))
    throw new AppError("فقط ادمین سامانه مجاز است.",403);
  await setAuditActor(tx,actorId);
  const unit=await tx.productionUnit.findUnique({where:{id:target.id},include:{
    workflows:{orderBy:{cycle:"desc"},take:1,select:{cycle:true,id:true,steps:{select:{completionMode:true,status:true}}}}
  }});
  const old=unit?.workflows[0];
  if(!unit || unit.revision!==target.revision || !(unit.productSnapshot as {legacy?:boolean}).legacy ||
    !["DELIVERED","WAREHOUSE"].includes(unit.status) || old?.cycle!==1 || !old.steps.length ||
    !old.steps.every(s=>s.completionMode==="HISTORICAL"&&s.status==="APPROVED"))
    throw new AppError("فقط دستگاه قدیمی با گردش تکمیل‌شده قابل انتقال است. فهرست را تازه کنید.",409);
  const reason="انتقال دستگاه قدیمی به گردش جاری تولید";
  const run=await createWorkflow(tx,unit,actorId,reason);
  await tx.productionUnit.update({where:{id:unit.id,revision:target.revision},data:{revision:{increment:1},status:"WAITING"}});
  await tx.productionOrder.updateMany({where:{id:{in:[unit.orderId,unit.currentOrderId??unit.orderId]}},data:{revision:{increment:1}}});
  const before={runId:old.id,status:unit.status,deliveredAt:unit.deliveredAt?.toISOString()??null};
  const after={runId:run.id,cycle:run.cycle,templateId:run.templateId,status:"WAITING"};
  await recordEvent(tx,actorId,unit,unit.orderId,"LEGACY_WORKFLOW_STARTED",reason,before,after);
  await audit(tx,actorId,"LEGACY_WORKFLOW_STARTED","ProductionUnit",unit.id,before,after);
  return after;
}
export async function startDeviceWorkflow(input:unknown){
  const actorId=await admin(),target=selection.parse(input);
  return getDb().$transaction(tx=>convertDevice(tx,actorId,target),{timeout:30000});
}
