import { disabledEditions } from "./editions";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/http";
import { audit } from "@/modules/audit/service";
import { z } from "zod";
import { createHash } from "node:crypto";

type Tx = Prisma.TransactionClient;
const prefix = "catalog.retired.";
export const removalSchema = z.object({
  kind:z.enum(["parts","categories","products","boms"]), id:z.string().uuid(),
  confirmation:z.string().length(64).optional()
});
type Removal = z.infer<typeof removalSchema>;
export async function retiredIds(tx:Tx,kind:Removal["kind"]){
  const start = prefix+kind+".";
  const entries = await tx.systemSetting.findMany({where:{key:{startsWith:start}},select:{key:true}});
  return entries.map(x=>x.key.slice(start.length));
}
export async function ensureAvailable(tx:Tx,kind:Removal["kind"],id:string){
  if(await tx.systemSetting.findUnique({where:{key:prefix+kind+"."+id},select:{key:true}}))
    throw new AppError("این مورد از کاتالوگ حذف شده است. فهرست را تازه کنید.",409);
}

export function referencesPart(rows:Prisma.JsonValue,id:string){
  return Array.isArray(rows) && rows.some(r=>r && typeof r==="object" && !Array.isArray(r) &&
    (r.partModelId===id || Array.isArray(r.alternativeIds) && r.alternativeIds.includes(id)));
}

// A separate marker keeps the immutable BOM and all historical foreign keys intact.
export async function retireCatalog(tx:Tx, actorId:string, roles:string[], input:Removal){
  if(!roles.includes("ADMIN")) throw new AppError("حذف فقط برای مدیر اصلی سامانه مجاز است.",403);
  const {kind,id,confirmation}=input;
  await ensureAvailable(tx,kind,id);
  const item=kind==="parts"?await tx.partModel.findUnique({where:{id}}):
    kind==="products"?await tx.productModel.findUnique({where:{id}}):
    kind==="categories"?await tx.partCategory.findUnique({where:{id}}):
    await tx.bomVersion.findUnique({where:{id}});
  if(!item) throw new AppError("رکورد پیدا نشد.",404);
  const label="version" in item?"LOM · نسخه "+item.version:item.name+("partNumber" in item?" · "+item.partNumber:"");
  const parts=kind==="categories"?await tx.partModel.count({where:{categoryId:id,id:{notIn:await retiredIds(tx,"parts")}}}):0;
  const versions=kind==="categories"?[]:await tx.bomVersion.findMany({
    where:{id:{notIn:await retiredIds(tx,"boms"),...(kind==="boms"?{equals:id}:{})},...(kind==="products"?{productModelId:id}:{})},
    select:{id:true,version:true,productModel:{select:{partNumber:true,name:true}},rows:kind==="parts"},orderBy:{id:"asc"}
  });
  const affected=versions.filter(v=>kind!=="parts"||referencesPart(v.rows,id));
  const bomIds=affected.map(v=>v.id);
  const deviceBomIds = kind==="boms" && "version" in item
    ? (await tx.bomVersion.findMany({where:{productModelId:item.productModelId,version:item.version},select:{id:true}})).map(b=>b.id)
    : bomIds;
  const units=await tx.productionUnit.findMany({where:{OR:[
    {bomVersionId:{in:deviceBomIds}},...(kind==="products"?[{productModelId:id}]:[]),
    ...(kind==="parts"?[{components:{some:{partModelId:id}}}]:[])
  ]},select:{id:true,identifierSequence:true},orderBy:{identifierSequence:"asc"}});
  const preview={label,parts,products:kind==="boms"?affected.map(v=>v.productModel):[],devices:units.map(u=>u.identifierSequence),
    versions:affected.map(v=>v.productModel.partNumber+" · v"+v.version)};
  const token=createHash("sha256").update(JSON.stringify({actorId,kind,item,bomIds,units,preview})).digest("hex");
  if(!confirmation) return {...preview,token};
  if(token!==confirmation) throw new AppError("وابستگی‌ها تغییر کرده‌اند. دوباره بررسی کنید.",409);
  if(parts) throw new AppError("ابتدا قطعات این دسته را منتقل یا حذف کنید.",409);
  if(kind==="parts"){
    await tx.partAlternative.deleteMany({where:{OR:[{fromId:id},{toId:id}]}});
    await tx.partModel.update({where:{id},data:{active:false}});
  }
  if(kind==="products") await tx.productModel.update({where:{id},data:{active:false}});
  if(kind==="categories") await tx.partCategory.update({where:{id},data:{active:false}});
  const keys=new Set([kind+"."+id,...bomIds.map(b=>"boms."+b)]);
  await tx.systemSetting.createMany({data:[...keys].map(key=>({key:prefix+key,value:{actorId,kind,id}}))});
  await audit(tx,actorId,"CATALOG_RETIRED",kind,id,preview,{bomIds});
  return {...preview,token};
}

export async function configuredProductFilter(db:Tx){
  const hidden=await retiredIds(db,"boms");
  return {boms:{some:{version:{notIn:await disabledEditions(db)},customerId:null,orderReference:"",id:{notIn:hidden}}}};
}
