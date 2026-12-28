import { readFile,readdir } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getDb } from "../src/lib/db";
import { parseProjectExcel } from "../src/modules/catalog/excel";
import type { BomSnapshotRow } from "../src/modules/catalog/schemas";
import type { Prisma } from "../src/generated/prisma/client";

async function file(version:number,prefix:string) {
  const dir=join(process.argv[2],"version "+version);
  const names=(await readdir(dir)).filter(n=>n.startsWith(prefix)&&n.endsWith(".xlsx"));
  if(names.length!==1)throw Error(dir+" "+prefix);
  return readFile(join(dir,names[0]));
}
async function main(){
  const components=await file(1,"per_product");
  if(!components.equals(await file(2,"per_product")))throw Error("Component editions differ. Review before importing.");
  const source=await parseProjectExcel(await file(1,"product_part"),components);
  if(source.products.length!==26 || new Set(source.rows.map(r=>r.productPartNumber).filter(Boolean)).size!==14)throw Error("Unexpected source");
  const db=getDb();
  const categories=await db.partCategory.findMany({where:{active:true}});
  const parts=await db.partModel.findMany({where:{active:true}});
  let inserted=0,lines=0,detailed=0;
  await db.$transaction(async tx=>{
    for(const product of source.products){
      const p=await tx.productModel.findFirstOrThrow({where:{partNumber:product.partNumber}});
      const versions=await tx.bomVersion.findMany({where:{productModelId:p.id,customerId:null,orderReference:""}});
      const summary=versions.find(b=>b.version===2)?.rows as unknown as BomSnapshotRow[];
      // Use the reviewed category/model mapping only for exactly matching descriptions.
      if(!summary || summary.map(r=>r.notes.trim()).join(", ")!==product.description.split(",").map(s=>s.trim()).join(", "))throw Error("Description mismatch "+p.partNumber);
      const detail=source.rows.filter(r=>r.productPartNumber===p.partNumber);
      if(detail.length)detailed++;
      const rows=detail.length?detail.map(r=>{
        const cat=categories.find(c=>c.name.toLowerCase()===r.category.toLowerCase());
        if(!cat)throw Error("Category "+r.category);
        const match=(pn:string)=>parts.find(m=>m.categoryId===cat.id&&m.partNumber.toUpperCase()===pn&&!/[*?]/.test(pn));
        const model=match(r.partNumber),alt=match(r.alternativePartNumber);
        const quantity=Math.max(0,r.quantity);
        return {categoryId:cat.id,categoryName:cat.name,serialPolicy:cat.serialPolicy,requiresTest:cat.requiresTest,
          partModelId:model?.id??null,partNumber:r.partNumber,partName:r.name,variable:!model,optional:r.optional||!quantity,quantity,
          alternatives:alt?[{id:alt.id,name:alt.name,partNumber:alt.partNumber}]:[],alternativeIds:alt?[alt.id]:[],
          notes:[r.notes,!alt&&(r.alternativeName||r.alternativePartNumber)?"جایگزین: "+r.alternativeName+" "+r.alternativePartNumber:"",
            r.quantity<0?"تعداد نیاز به تعیین دارد":""].filter(Boolean).join(" · ")};
      }):summary;
      lines+=rows.length;
      const previous=versions.find(b=>b.version===1);
      if(previous){
        if(!isDeepStrictEqual(previous.rows,rows))throw Error("Existing edition differs: "+p.partNumber);
        continue;
      }
      const data={productModelId:p.id,customerId:null,orderReference:"",derivedFromId:null,reason:"LOM v1 - "+p.partNumber,rows:rows as unknown as Prisma.InputJsonValue};
      if(process.argv.includes("--apply")){
        await tx.bomVersion.create({data:{...data,version:1,contentHash:createHash("sha256").update(JSON.stringify(data)).digest("hex")}});
        inserted++;
      }
    }
  },{timeout:60000});
  console.log({products:source.products.length,detailed,lines,inserted});
}
main().catch(e=>{console.error(e);process.exitCode=1});
