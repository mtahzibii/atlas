import {matrixExcel} from "@/modules/catalog/matrix-excel";
import {Workbook} from "exceljs";
import { expect,it } from "vitest";
import { productMatrix,differingColumns } from "@/modules/catalog/product-matrix";
import type { Product,Bom } from "@/modules/catalog/types";

const products=["SGA-740X2","SGA-940X4","WAC-DS04"].map(id=>({id,partNumber:id} as Product));
function bom(index:number,version:number,quantity:number){
  return {productModelId:products[index].id,version,rows:[
    {categoryName:"RAM",notes:"16G · توضیح",quantity},
    {categoryName:"RAM",partName:"Memory",partNumber:"M2",quantity:1},
    {categoryName:"FC Card",notes:"FC up to 16G",quantity:0,optional:true}
  ]} as unknown as Bom;
}
it("omits source commentary from technical specifications",()=>{
  const b=bom(0,2,1);
  b.rows[0].notes="Supermicro MB X10 · یک مادربرد برای هر نود، تعداد در Word تصریح نشده است.";
  const row=productMatrix(products,[b],"2")[0];
  expect(row.cells.get("RAM")?.[0]).toBe("1 × Supermicro MB X10");
  expect(row.search).not.toContain("word");
});
it("keeps all component lines, quantity and optional capabilities separate",()=>{
  const models=productMatrix(products,[bom(0,2,8),bom(1,2,4)],"2");
  expect(models[0].cells.get("RAM")).toEqual(["8 × 16G","1 × Memory · M2"]);
  expect(models[0].cells.get("FC Card")?.[0]).toContain("اختیاری");
  expect(differingColumns(models.slice(0,2),["RAM","FC Card"])).toEqual(["RAM"]);
  expect(models[2].bom).toBeUndefined();
});
it("compares only standard versions and does not silently substitute an older version",()=>{
  const versions=[bom(0,1,1),bom(0,3,3),{...bom(0,4,4),orderReference:"order"}];
  expect(productMatrix(products,versions,"")[0].bom?.version).toBe(3);
  expect(productMatrix(products,versions,"2")[0].bom).toBeUndefined();
});
it("applies independent versions and exports only visible differences",async()=>{
  const rows=productMatrix(products,[bom(0,1,1),bom(0,2,4),bom(1,2,4)],"2",{[products[0].id]:"1"}).slice(0,2);
  const keys=differingColumns(rows,["RAM","FC Card"]);
  expect(keys).toEqual(["RAM"]);
  const book=new Workbook();
  await book.xlsx.load(await matrixExcel(rows,keys,keys,"2"));
  const sheet=book.worksheets[0];
  expect(sheet.rowCount).toBe(3);
  expect(sheet.columnCount).toBe(2);
  expect(sheet.getCell("A2").text).toContain("نسخه ۱");
  expect(sheet.getCell("A3").text).toContain("نسخه ۲");
  expect(sheet.getCell("B2").text).toBe(rows[0].cells.get("RAM")!.join("\n"));
  expect(sheet.getCell("B2").font).toMatchObject({name:"Vazirmatn",size:12});
});
