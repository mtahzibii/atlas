import {it,expect} from "vitest";
import {getDb} from "@/lib/db";
import {standardDownload,standardImport,standardVersion} from "@/modules/catalog/standard-import";
import {workbook} from "@/modules/catalog/excel";
import {retiredIds} from "@/modules/catalog/retirement";
it.runIf(process.env.ATLAS_CATALOG_ROLLBACK_TEST==="1")("previews, updates and forks standard editions without changing historical rows",async()=>{
 const stop=new Error("standard rollback");
 await expect(getDb().$transaction(async tx=>{
  const actorId=(await tx.user.findUniqueOrThrow({where:{username:"admin"}})).id;
  for(const version of [1,2]){
    const bytes=await (await standardDownload(tx,version)).xlsx.writeBuffer();
    const book=await workbook(Buffer.from(bytes));
    expect(standardVersion(book)).toBe(version);
    expect((await standardImport(tx,book,version)).changes).toHaveLength(0);
    const sheet=book.getWorksheet("LOM")!;
    const code=sheet.getCell("B5").text;
    const source=await tx.bomVersion.findFirstOrThrow({where:{version,productModel:{partNumber:code},customerId:null,orderReference:"",id:{notIn:await retiredIds(tx,"boms")}}});
    const qty=Number(sheet.getCell("G5").value);
    sheet.getCell("G5").value=qty+1;
    const preview=await standardImport(tx,book,version);
    expect(preview.changes.map(x=>x.pn)).toEqual([code]);
    const args={actorId,selected:[code],token:preview.token};
    sheet.getCell("G5").value=qty+2;
    await expect(standardImport(tx,book,version,args)).rejects.toThrow();
    sheet.getCell("G5").value=qty+1;
    await standardImport(tx,book,version,{...args,mode:"new"});
    expect(await retiredIds(tx,"boms")).not.toContain(source.id);
    const fork=await tx.bomVersion.findFirstOrThrow({where:{version:preview.nextVersion,derivedFromId:source.id}});
    const rows=source.rows as Record<string,unknown>[];
    expect(fork.rows).toEqual([{...rows[0],quantity:qty+1},...rows.slice(1)]);
    const current=await standardImport(tx,book,version);
    await standardImport(tx,book,version,{...args,mode:"update",token:current.token});
    expect(await retiredIds(tx,"boms")).toContain(source.id);
    expect((await tx.bomVersion.findUniqueOrThrow({where:{id:source.id}})).rows).toEqual(source.rows);
    await expect(standardImport(tx,book,version)).rejects.toThrow();
  }
  throw stop;
 },{timeout:55000})).rejects.toBe(stop);
},60000);
