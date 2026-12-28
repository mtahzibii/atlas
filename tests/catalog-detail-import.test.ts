import {it,expect} from "vitest";
import ExcelJS from "exceljs";
import {detailSheets} from "@/modules/catalog/detail-import";

function example(){
  const book=new ExcelJS.Workbook();
  book.addWorksheet("Products").addRows([["Product PN"],["SGA-740X2"],["WAC-DS04"]]);
  book.addWorksheet("LOM").addRows([["Product PN"],["SGA-740X2","RAM","16G","",8]]);
  const sheet=book.addWorksheet("SGA-740X2");
  sheet.addRows([["SGA-740X2 | LOM v2"],["ردیف","آیتم","مدل","پارت نامبر مدل","تعداد","توضیحات"],
    [1,"RAM","16G","—","۱۲","انتخاب مدل هنگام تولید"],
    [2,"FC Card","FC 16G","—",0,"توضیح · اختیاری"]]);
  return {book,sheet};
}
it("takes the dedicated worksheet over the summary and accepts Persian quantities",()=>{
  const {book}=example();
  const result=detailSheets(book)!;
  expect(result).toHaveLength(1);
  expect(result[0].lines[0]).toMatchObject({quantity:12,variable:true,pn:""});
  expect(result[0].lines[1]).toMatchObject({optional:true,note:"توضیح",quantity:0});
});
it("keeps the original format available",()=>{
  const {book,sheet}=example();
  book.removeWorksheet(sheet.id);
  expect(detailSheets(book)).toBeNull();
});
it("rejects formulas, ambiguous quantities and mismatched part numbers",()=>{
  const {book,sheet}=example();
  for(const value of [-1,0,2.1,{formula:"1+2",result:3}]){
    sheet.getCell("E3").value=value;
    expect(()=>detailSheets(book)).toThrow();
  }
  sheet.getCell("E3").value=2;
  sheet.getCell("A1").value="WAC-DS04 | LOM v2";
  expect(()=>detailSheets(book)).toThrow();
});
