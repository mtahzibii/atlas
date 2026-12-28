import {disabledEditions} from "./editions";
import ExcelJS from "exceljs";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/http";
import { retiredIds } from "./retirement";
import { contentHash, publishBom } from "./service";
import { normalizePartNumber, type BomSnapshotRow, type BomRowInput } from "./schemas";
import { categoryName, cleanText } from "./excel";

const headers=["ردیف","آیتم","مدل","پارت نامبر مدل","تعداد","توضیحات"];
const marker="فهرست قطعات این مدل در فایل مبنا ارائه نشده است.";
const normalize=(s:string)=>cleanText(s).replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16));
function text(cell:ExcelJS.Cell){
  if(cell.type===ExcelJS.ValueType.Formula || cell.type===ExcelJS.ValueType.Error)throw new AppError("مقدار ثابت وارد کنید. "+cell.worksheet.name+"!"+cell.address);
  return cleanText(cell.text);
}
type Line={category:string;name:string;pn:string;quantity:number;optional:boolean;variable:boolean;note:string};
type Sheet={pn:string;lines:Line[]};
export function detailSheets(book:ExcelJS.Workbook):Sheet[]|null{
  const products=book.getWorksheet("Products");
  if(!products)return null;
  const ids=new Set<string>();
  products.eachRow((row,n)=>{if(n>1)ids.add(normalizePartNumber(text(row.getCell(1))));});
  const sheets=book.worksheets.filter(s=>!["Products","Part Numbers","LOM","راهنما","Sales","Options","Rules"].includes(s.name));
  if(!sheets.some(s=>ids.has(normalizePartNumber(s.name))||s.getCell("A1").text.includes("|")||s.getCell("A2").text==="ردیف"))return null;
  const result:Sheet[]=[];
  for(const sheet of sheets){
    const pn=normalizePartNumber(sheet.name);
    if(result.some(r=>r.pn===pn)||!ids.has(pn)||normalizePartNumber(text(sheet.getCell("A1")).split("|")[0])!==pn||
      headers.some((h,i)=>text(sheet.getCell(2,i+1))!==h))
      throw new AppError("نام برگه، پارت‌نامبر یا ستون‌ها را بررسی کنید. "+sheet.name);
    const lines:Line[]=[];
    sheet.eachRow((row,n)=>{
      if(n<=2)return;
      const [index,item,model,code,count,description]=headers.map((_,i)=>text(row.getCell(i+1)));
      if(![index,item,model,code,count,description].some(Boolean)||index===marker&&row.getCell(2).isMerged)return;
      const pn=/^[-–—]$/.test(code)?"":normalizePartNumber(code);
      const flags=description.split("·").map(t=>t.trim()).filter(Boolean);
      const optional=flags.includes("اختیاری");
      const variable=!pn||flags.includes("انتخاب مدل هنگام تولید");
      const note=flags.filter(t=>!["اختیاری","انتخاب مدل هنگام تولید"].includes(t)).join(" · ");
      const quantity=Number(normalize(count));
      if(!item||!model||!/^\d+$/.test(normalize(count))||quantity>10000||(!quantity&&!optional))
        throw new AppError(sheet.name+" · ردیف "+n+" — آیتم، مدل و تعداد صحیح الزامی است. تعداد صفر فقط برای قطعه اختیاری مجاز است.");
      lines.push({category:categoryName(item),name:model,pn,quantity,variable,optional,note});
    });
    if(lines.length>300)throw new AppError("حداکثر ۳۰۰ ردیف مجاز است. "+pn);
    if(lines.length)result.push({pn,lines});
  }
  if(!result.length)throw new AppError("هیچ برگه‌ای با قطعات قابل بررسی پیدا نشد.");
  return result;
}

function display(r:BomSnapshotRow):Line{
  const [spec,...notes]=r.notes.split(" · ");
  const name=r.partName || spec.replace(/^\d+x\s*/i,"") || "—";
  return {category:categoryName(r.categoryName),name:cleanText(name),pn:normalizePartNumber(r.partNumber),
    quantity:r.quantity,variable:r.variable,optional:r.optional,note:cleanText(r.partName?r.notes:notes.join(" · "))};
}
const key=(r:Line)=>JSON.stringify([r.category,r.name,r.pn,r.quantity,r.variable,r.optional,r.note]);
const signature=(rows:Line[])=>rows.map(key).sort();
export type DetailPreview={kind:"details";token:string;checked:number;changes:{pn:string;before:number;after:number;items:{item:string;previous:string;next:string}[]}[]};
export async function importDetails(tx:Prisma.TransactionClient,sheets:Sheet[],commit?:{actorId:string;token:string;selected:string[]}){
  if((await disabledEditions(tx)).includes(2))throw new AppError("نسخه LOM غیرفعال است.",409);
  const retired=await retiredIds(tx,"boms");
  const products=await tx.productModel.findMany({where:{partNumber:{in:sheets.map(s=>s.pn)},active:true,id:{notIn:await retiredIds(tx,"products")}},
    select:{id:true,partNumber:true,boms:{where:{version:2,customerId:null,orderReference:""},select:{id:true,rows:true}}}});
  const map=new Map(products.map(p=>[p.partNumber,p]));
  const changes:DetailPreview["changes"]=[];
  const jobs=[];
  for(const {pn,lines} of sheets){
    const product=map.get(pn);
    if(!product)throw new AppError("محصول فعال پیدا نشد. "+pn);
    const bom=product.boms.find(b=>!retired.includes(b.id));
    if(!bom&&product.boms.length)throw new AppError("نسخه ۲ قبلاً حذف شده است. "+pn);
    const old=(bom?.rows??[]) as unknown as BomSnapshotRow[];
    const previous=old.map(display);
    if(JSON.stringify(signature(previous))===JSON.stringify(signature(lines)))continue;
    const items=[...new Set([...previous,...lines].map(l=>l.category))].filter(c=>
      JSON.stringify(signature(previous.filter(l=>l.category===c)))!==JSON.stringify(signature(lines.filter(l=>l.category===c))));
    const describe=(list:Line[],category:string)=>list.filter(r=>r.category===category)
      .map(r=>[r.quantity+" × "+r.name,r.pn,r.note,r.optional?"اختیاری":"",r.variable?"انتخاب در تولید":""].filter(Boolean).join(" · ")).join(" / ")||"—";
    changes.push({pn,before:old.length,after:lines.length,items:items.map(item=>({
      item,previous:describe(previous,item),next:describe(lines,item)
    }))});
    jobs.push({pn,productId:product.id,bomId:bom?.id,old,previous,lines});
  }
  const token=contentHash(jobs.map(j=>[j.productId,j.bomId,j.lines]));
  const report:DetailPreview={kind:"details",token,checked:sheets.length,changes};
  if(!commit)return report;
  if(token!==commit.token||commit.selected.some(p=>!changes.some(c=>c.pn===p)))throw new AppError("فایل یا نسخه کاتالوگ تغییر کرده است. دوباره بررسی کنید.",409);
  const categories=await tx.partCategory.findMany({where:{active:true},select:{name:true,id:true}});
  const parts=await tx.partModel.findMany({where:{active:true,partNumber:{in:jobs.flatMap(j=>j.lines.map(l=>l.pn)).filter(Boolean)}},select:{id:true,partNumber:true,categoryId:true,name:true}});
  for(const job of jobs.filter(j=>commit.selected.includes(j.pn))){
    const available=new Set(job.previous.map((_,i)=>i));
    const rows:BomRowInput[]=job.lines.map(l=>{
      const category=categories.find(c=>c.name===l.category);
      const part=l.pn?parts.find(p=>p.partNumber===l.pn):undefined;
      const location=job.pn+" · "+l.category+" · "+l.name;
      if(!category)throw new AppError("دسته فعال پیدا نشد. "+location);
      if(l.pn&&(!part||part.categoryId!==category.id||cleanText(part.name)!==l.name))
        throw new AppError("مدل و پارت‌نامبر را با کاتالوگ تطبیق دهید. "+location+" · "+l.pn);
      const match=[...available].find(k=>key(job.previous[k])===key(l))??
        [...available].find(k=>job.previous[k].category===l.category&&job.previous[k].pn===l.pn&&job.previous[k].name===l.name);
      if(match!==undefined)available.delete(match);
      const old=match===undefined?undefined:job.old[match];
      const notes=match!==undefined&&job.previous[match].note===l.note&&job.previous[match].quantity===l.quantity?
        job.old[match].notes:part?l.note:[l.name,l.note].filter(Boolean).join(" · ");
      return {categoryId:category.id,partModelId:part?.id??null,quantity:l.quantity,optional:l.optional,variable:l.variable,notes,alternativeIds:old?.alternativeIds??[]};
    });
    const latest=await tx.bomVersion.aggregate({where:{productModelId:job.productId},_max:{version:true}});
    await publishBom(tx,commit.actorId,{productModelId:job.productId,expectedLatestVersion:latest._max.version??0,
      publication:job.bomId?"update":"new",derivedFromId:job.bomId??null,rows,reason:"ورود اکسل از برگه "+job.pn},2);
  }
  return report;
}
