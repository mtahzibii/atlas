import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { principalName } from "@/modules/auth/access";
import { transactionLock } from "@/lib/transaction-lock";
import { audit, setAuditActor } from "@/modules/audit/service";
import { requireActor } from "@/modules/auth/service";
import { closeComponent } from "@/modules/assembly/service";

const schema = z.object({
  kind: z.enum(["customers","orders","units"]), id: z.string().uuid(),
  confirmation: z.string().regex(/^[0-9a-f]{64}$/).optional(),
}).strict();

type Target = z.infer<typeof schema>;

export async function removalInTransaction(tx: Prisma.TransactionClient, actorId:string, target:Target) {
  const {kind,id,confirmation}=target;
  await transactionLock(tx,"atlas:admin-write");
  const admin=await tx.user.findFirst({where:{id:actorId,username:principalName(),active:true,roles:{some:{role:{code:"ADMIN"}}}},select:{id:true}});
  if(!admin)throw new AppError("فقط ادمین سامانه مجاز به حذف است.",403);

  const customer=kind==="customers" ? await tx.customer.findUnique({where:{id},select:{name:true}}) : null;
  const orders=kind==="units" ? [] : await tx.productionOrder.findMany({
    where:kind==="orders"?{id}:{customerId:id}, select:{id:true,number:true,revision:true,
      _count:{select:{files:true,lines:true}}},orderBy:{id:"asc"}
  });
  const orderIds=orders.map(o=>o.id);
  const units=await tx.productionUnit.findMany({
    where:kind==="units"?{id}:{OR:[
      {currentOrderId:{in:orderIds}}, {orderId:{in:orderIds},currentOrderId:null},
      ...(kind==="customers"?[{customerId:id}]:[])
    ]},
    select:{id:true,identifier:true,identifierSequence:true,revision:true,customerId:true,currentOrderId:true,orderId:true,
      order:{select:{number:true}},currentOrder:{select:{number:true}},
      productModel:{select:{partNumber:true}},unitType:true,
      _count:{select:{partsChanges:true,documentLinks:{where:{removal:null}}}}},
    orderBy:[{identifierSequence:"asc"},{id:"asc"}]
  });
  const label=kind==="customers"?customer?.name:kind==="orders"?orders[0]?.number:units[0]?.identifierSequence;
  if(label==null)throw new AppError("این مورد پیدا نشد یا قبلاً حذف شده است.",404);
  const ids=units.map(u=>u.id);
  if(kind==="customers" && units.some(u=>u.customerId!==id || (u.currentOrderId && !orderIds.includes(u.currentOrderId))))
    throw new AppError("یک دستگاه به سفارش یا مشتری دیگری مرتبط است. ابتدا تخصیص آن را بررسی کنید.",409);
  if(orderIds.length && await tx.productionUnit.count({where:{orderId:{in:orderIds},id:{notIn:ids}}}))
    throw new AppError("این سفارش مبدأ دستگاهی است که به سفارش دیگری منتقل شده است. برای حفظ سوابق آن، حذف متوقف شد.",409);
  if(ids.length){
    const child=await tx.productionUnit.findFirst({where:{parentId:{in:ids},id:{notIn:ids}},select:{identifierSequence:true}});
    if(child)throw new AppError("ابتدا والد DAE با شناسه تولید "+child.identifierSequence+" را تغییر دهید یا آن را جداگانه حذف کنید.",409);
  }
  const installed=await tx.unitComponent.findMany({
    where:{unitId:{in:ids},removedAt:null},orderBy:{id:"asc"},
    include:{partModel:{select:{partNumber:true,name:true}},
      physicalPart:{select:{serial:true,testedPart:{select:{id:true,result:true,installedUnitId:true}}}}}
  });
  const testedIds=installed.flatMap(c=>c.physicalPart?.testedPart?[c.physicalPart.testedPart.id]:[]);
  if(installed.some(c=>c.physicalPart?.testedPart && c.physicalPart.testedPart.installedUnitId!==c.unitId) ||
    await tx.testedPart.count({where:{installedUnitId:{in:ids},id:{notIn:testedIds}}}))
    throw new AppError("اطلاعات نصب و تست قطعه هم‌خوانی ندارد. ابتدا سوابق نصب را بررسی کنید.",409);
  const stages=await tx.workflowStep.findMany({
    where:{run:{unitId:{in:ids}}},orderBy:{id:"asc"},
    select:{id:true,revision:true,checklistBinding:{select:{id:true}},
      _count:{select:{files:true,documentLinks:{where:{removal:null}}}}}
  });
  const dependencies={
    orderFiles:orders.reduce((sum,o)=>sum+o._count.files,0),
    orderLines:orders.reduce((sum,o)=>sum+o._count.lines,0),
    stages:stages.length,checklists:stages.filter(s=>s.checklistBinding).length,
    stageFiles:stages.reduce((sum,s)=>sum+s._count.files,0),
    documentLinks:units.reduce((sum,u)=>sum+u._count.documentLinks,0)+stages.reduce((sum,s)=>sum+s._count.documentLinks,0),
    changes:units.reduce((sum,u)=>sum+u._count.partsChanges,0),
  };
  const devices=units.map(u=>({sequence:u.identifierSequence,model:u.productModel.partNumber,type:u.unitType,
    order:u.currentOrder?.number??u.order.number,originalOrder:u.order.number}));
  const byId=new Map(units.map(u=>[u.id,u]));
  const parts=installed.map(c=>({id:c.id,sequence:byId.get(c.unitId)!.identifierSequence,
    model:c.partModel.partNumber,name:c.partModel.name,serial:c.physicalPart?.serial??null,
    disposition:c.physicalPart?.testedPart?.result==="FAIL"?"DEFECTIVE":"FREE"}));
  const token=createHash("sha256").update(JSON.stringify([actorId,kind,id,label,orders,units,parts,stages,testedIds])).digest("hex");
  const preview={label:String(label),orders:orders.map(o=>o.number),units:devices.map(u=>u.sequence),devices,parts,dependencies,token};
  if(!confirmation)return preview;
  if(confirmation!==token)throw new AppError("اطلاعات تغییر کرده است. موارد حذف را دوباره بررسی کنید.",409);

  await setAuditActor(tx,actorId);
  // Close the active installation and retain the serial's test and movement history.
  const reason="آزادسازی قطعه هنگام حذف "+({units:"دستگاه",orders:"سفارش",customers:"مشتری"}[kind])+" "+label;
  for(const [index,component] of installed.entries()){
    await closeComponent(tx,actorId,component,byId.get(component.unitId)!,reason,parts[index].disposition);
  }
  const deletedAt=new Date();
  const changed=async (result:{count:number},expected:number)=>{
    if(result.count!==expected)throw new AppError("تعداد رکوردها تغییر کرد. دوباره تلاش کنید.",409);
  };
  if(ids.length)await changed(await tx.productionUnit.updateMany({
    where:{id:{in:ids}}, data:{deletedAt,currentOrderId:null,revision:{increment:1}}
  }),ids.length);
  if(orderIds.length)await changed(await tx.productionOrder.updateMany({
    where:{id:{in:orderIds}}, data:{deletedAt,revision:{increment:1}}
  }),orderIds.length);
  if(customer)await changed(await tx.customer.updateMany({where:{id},data:{deletedAt,active:false}}),1);
  await audit(tx,actorId,"ADMIN_SOFT_DELETE",kind,id,{label,orders,units,dependencies,parts},{deletedAt:deletedAt.toISOString()});
  return preview;
}

export async function removeProduction(input:unknown) {
  const actor=await requireActor();
  if(!actor.roleCodes.includes("ADMIN"))throw new AppError("دسترسی حذف ندارید.",403);
  const target=schema.parse(input);
  return getDb().$transaction(tx=>removalInTransaction(tx,actor.id,target),{isolationLevel:"Serializable",timeout:30000});
}
