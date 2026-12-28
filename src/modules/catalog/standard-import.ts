import ExcelJS from "exceljs";
import type {Prisma} from "@/generated/prisma/client";
import {AppError} from "@/lib/http";
import {audit} from "@/modules/audit/service";
import {disabledEditions} from "./editions";
import {retiredIds} from "./retirement";
import {contentHash} from "./service";
import {technicalSpec} from "./technical-spec";
import {categoryName,cleanText} from "./excel";
import {normalizePartNumber as pn,type BomSnapshotRow} from "./schemas";
import type {DetailPreview} from "./detail-import";

type Tx=Prisma.TransactionClient;
type Commit={actorId:string;token:string;selected:string[];mode?:"new"|"update"};
const headers=["Product family","Product PN","Description","Item","Item model","Item PN","Quantity","Serial number"];
const standard={customerId:null,orderReference:""};
const quantity=(r:BomSnapshotRow)=>r.notes.includes("تعداد نیاز به تعیین دارد")&&!r.quantity?
  r.notes.includes("2 or 4")?"2 or 4":"":String(r.quantity);
const modelName=(r:BomSnapshotRow)=>r.partName||(!r.partModelId&&r.variable&&!/^(optional|none|to be determined|تعداد)/i.test(r.notes)?technicalSpec(r).replace(/^\d+x\s*/i,""):"");
function text(cell:ExcelJS.Cell){
  if(cell.type===ExcelJS.ValueType.Formula||cell.type===ExcelJS.ValueType.Error)throw new AppError("مقدار ثابت وارد کنید. "+cell.address);
  return cleanText(cell.text);
}
export function standardVersion(book:ExcelJS.Workbook){
  const sheet=book.getWorksheet("LOM");
  if(!sheet)return;
  const match=text(sheet.getCell("A1")).match(/Standard edition\s+(\d+)$/i);
  if(!match)return;
  if(!Number.isSafeInteger(+match[1])||+match[1]<1||headers.some((h,i)=>text(sheet.getCell(4,i+1))!==h))
    throw new AppError("عنوان نسخه یا ستون‌های برگه LOM تغییر کرده است.");
  return +match[1];
}
async function sources(tx:Tx,version:number){
  if((await disabledEditions(tx)).includes(version))throw new AppError("نسخه غیرفعال است.");
  const list=await tx.bomVersion.findMany({where:{...standard,version,id:{notIn:await retiredIds(tx,"boms")},productModel:{active:true}},
    include:{productModel:true},orderBy:{productModel:{partNumber:"asc"}}});
  if(!list.length)throw new AppError("نسخه استاندارد موجود نیست.");
  return list;
}
export async function standardDownload(tx:Tx,version:number){
  const book=new ExcelJS.Workbook(), sheet=book.addWorksheet("LOM"), products=book.addWorksheet("Products");
  sheet.addRow(["Atlas • List of materials / Standard edition "+version]);
  sheet.addRow(["Only edit Item, Item model, Item PN and Quantity."]);
  sheet.addRow(["Serial numbers are entered during production."]);
  sheet.addRow(headers);
  products.addRow(["Product family","Product PN","Description","LOM items","Source ID"]);
  products.getColumn(5).hidden=true;
  for(const b of await sources(tx,version)){
    const p=b.productModel, rows=b.rows as unknown as BomSnapshotRow[];
    const meta=[p.family,p.partNumber,p.description||p.name];
    products.addRow([...meta,rows.length,b.id]);
    for(const r of rows)sheet.addRow([...meta,r.categoryName,modelName(r),r.partNumber,quantity(r)===String(r.quantity)?r.quantity:quantity(r),""]);
  }
  for(const s of [sheet,products]){
    const h=s===sheet?4:1,last=s===sheet?"H":"D";
    s.views=[{state:"frozen",ySplit:h}];
    s.autoFilter="A"+h+":"+last+s.rowCount;
    [21,23,56,30,44,30,16,24].slice(0,s===sheet?8:4).forEach((w,i)=>s.getColumn(i+1).width=w);
    s.eachRow((row,n)=>{
      row.height=n<=h?29:76;
      row.eachCell(c=>{
        c.font={name:"Vazirmatn",size:12,bold:n<=h,color:{argb:n<=h?"FFFFFFFF":"FF18324A"}};
        c.fill={type:"pattern",pattern:"solid",fgColor:{argb:n<=h?"FF245476":n%2?"FFF1F6FA":"FFFFFFFF"}};
        c.alignment={vertical:"middle",wrapText:true};
      });
    });
  }
  for(let n=1;n<4;n++)sheet.mergeCells("A"+n+":H"+n);
  return book;
}
type Line={category:string;model:string;code:string;q:string;line:number};
const key=(r:Line)=>JSON.stringify([r.category,r.model,r.code]);
const label=(r:Line)=>[r.model,r.code,r.q&&r.q+" عدد"].filter(Boolean).join(" · ")||"—";
export async function standardImport(tx:Tx,book:ExcelJS.Workbook,version:number,commit?:Commit){
  const list=await sources(tx,version), sheet=book.getWorksheet("LOM")!;
  const groups=new Map<string,Line[]>(), ids=new Map<string,string>();
  const products=book.getWorksheet("Products");
  if(products?.getCell("E1").text==="Source ID")products.eachRow((r,i)=>{if(i>1)ids.set(pn(text(r.getCell(2))),text(r.getCell(5)))});
  sheet.eachRow((row,i)=>{
    if(i<=4)return;
    const [family,product,,item,model,code,count,serial]=headers.map((_,j)=>text(row.getCell(j+1)));
    if(![family,product,item,model,code,count,serial].some(Boolean))return;
    const id=pn(product),b=list.find(x=>x.productModel.partNumber===id);
    if(!b||family!==b.productModel.family||!item||serial)throw new AppError("ردیف "+i+" · محصول، خانواده و آیتم را بررسی کنید و سریال را خالی بگذارید.");
    if(ids.size&&ids.get(id)!==b.id)throw new AppError("نسخه تغییر کرده است. فایل جدید بگیرید. "+id,409);
    const group=groups.get(id)??[];
    group.push({category:categoryName(item),model,code:pn(code),q:count.replace(/[۰-۹٠-٩]/g,d=>String(d.charCodeAt(0)%16)),line:i});
    if(group.length>300)throw new AppError("حداکثر ۳۰۰ ردیف برای هر محصول مجاز است.");
    groups.set(id,group);
  });
  if(!groups.size)throw new AppError("برگه LOM خالی است.");
  const categories=await tx.partCategory.findMany({where:{active:true}});
  const parts=await tx.partModel.findMany({where:{active:true}});
  const jobs:{b:typeof list[number];rows:BomSnapshotRow[];id:string}[]=[];
  const changes:DetailPreview["changes"]=[];
  for(const [id,lines] of groups){
    const b=list.find(x=>x.productModel.partNumber===id)!;
    const old=b.rows as unknown as BomSnapshotRow[];
    const prev=old.map((r,line)=>({category:r.categoryName,model:cleanText(modelName(r)),code:pn(r.partNumber),q:quantity(r),line}));
    const free=new Set(prev.map((_,i)=>i));
    const exact=lines.map(l=>{
      const i=prev.findIndex((r,k)=>free.has(k)&&key(l)===key(r)&&l.q===r.q);
      if(i>=0)free.delete(i);
      return i;
    });
    const rows=lines.map((l,j)=>{
      if(exact[j]>=0)return old[exact[j]];
      const i=prev.findIndex((r,k)=>free.has(k)&&key(r)===key(l));
      const error=(message:string)=>new AppError(id+" · ردیف "+l.line+" · "+message);
      if(!/^\d+$/.test(l.q)||+l.q>10000)throw error("تعداد صحیح وارد کنید.");
      if(i>=0){
        free.delete(i);
        const r=old[i];
        return {...r,quantity:+l.q,optional:r.optional||!+l.q};
      }
      const c=categories.find(c=>c.name===l.category);
      const part=l.code?parts.find(p=>pn(p.partNumber)===l.code&&p.categoryId===c?.id):null;
      if(!c||!l.model||l.code&&(!part||cleanText(part.name)!==l.model))
        throw error("مدل و پارت‌نامبر باید با کاتالوگ مطابق باشند. برای مدل متغیر، کد را خالی بگذارید.");
      return {categoryId:c.id,categoryName:c.name,serialPolicy:c.serialPolicy,requiresTest:c.requiresTest,
        partModelId:part?.id??null,partName:part?.name??"",partNumber:part?.partNumber??"",variable:!part,
        notes:part?"":l.model,optional:!+l.q,quantity:+l.q,alternativeIds:[],alternatives:[]};
    });
    if(!free.size&&exact.every(i=>i>=0))continue;
    const describe=(rs:Line[],c:string)=>rs.filter(r=>r.category===c).map(label).sort().join(" / ")||"—";
    const items=[...new Set([...prev,...lines].map(l=>l.category))].map(item=>({item,previous:describe(prev,item),next:describe(lines,item)})).filter(d=>d.previous!==d.next);
    if(!items.length)continue;
    changes.push({pn:id,before:old.length,after:rows.length,items});
    jobs.push({b,rows,id});
  }
  const max=await tx.bomVersion.aggregate({where:standard,_max:{version:true}});
  const nextVersion=(max._max.version??version)+1;
  const token=contentHash([version,nextVersion,list.map(b=>b.id),jobs.map(j=>[j.id,j.rows])]);
  const report={kind:"details" as const,version,nextVersion,checked:groups.size,changes,token};
  if(!commit)return report;
  if(token!==commit.token||commit.selected.some(id=>!jobs.some(j=>j.id===id)))throw new AppError("فایل یا کاتالوگ تغییر کرده است. دوباره بررسی کنید.",409);
  const target=commit.mode==="new"?nextVersion:version;
  if((await disabledEditions(tx)).includes(target))throw new AppError("نسخه غیرفعال است.");
  for(const {b,rows,id} of jobs.filter(j=>commit.selected.includes(j.id))){
    const latest=await tx.bomVersion.aggregate({where:{productModelId:b.productModelId,version:target},_max:{revision:true}});
    const data={productModelId:b.productModelId,...standard,derivedFromId:b.id,reason:"ورود اکسل استاندارد · "+id,rows:rows as unknown as Prisma.InputJsonValue};
    const created=await tx.bomVersion.create({data:{...data,version:target,revision:(latest._max.revision??0)+1,createdById:commit.actorId,contentHash:contentHash(data)}});
    if(target===version)await tx.systemSetting.create({data:{key:"catalog.retired.boms."+b.id,value:{actorId:commit.actorId,replacedBy:created.id}}});
    await audit(tx,commit.actorId,target===version?"BOM_UPDATED":"BOM_PUBLISHED","BomVersion",created.id,{id:b.id},{version:target,reason:data.reason});
  }
  return report;
}
