import { Workbook } from "exceljs";
import { persianDigits } from "@/lib/date";
import { columnTitle, missingVersion, noDifferences, type productMatrix } from "./product-matrix";

export async function matrixExcel(rows:ReturnType<typeof productMatrix>,columns:string[],differences:string[],edition:string) {
  const book=new Workbook();
  const sheet=book.addWorksheet("مقایسه محصولات",{
    views:[{rightToLeft:true,state:"frozen",xSplit:1,ySplit:1,showGridLines:false}],
    pageSetup:{orientation:"landscape",fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:"1:1"}
  });
  const headers=["پارت‌نامبر محصول",...(columns.length?columns.map(columnTitle):[noDifferences])];
  sheet.columns=headers.map((_,i)=>({width:i===0?32:columns.length?34:52}));
  sheet.addRow(headers);
  for(const {product,bom,cells} of rows){
    const info=[product.family,bom?"نسخه "+persianDigits(bom.version):"فاقد نسخه",!product.active?"غیرفعال":""].filter(Boolean).join(" · ");
    const values=columns.length && bom ? columns.map(c=>cells.get(c)?.join("\n")??"—") : [bom?"—":missingVersion(edition)];
    const line=sheet.addRow([product.partNumber+"\n"+info,...values]);
    if(!bom && columns.length>1)sheet.mergeCells(line.number,2,line.number,headers.length);
    const lines=Math.max(2,...values.map(v=>v.split("\n").reduce((n,s)=>n+Math.max(1,Math.ceil(s.length/26)),0)));
    line.height=Math.min(409,lines*23+10);
  }
  sheet.getRow(1).height=38;
  sheet.autoFilter={from:"A1",to:{row:sheet.rowCount,column:headers.length}};
  sheet.eachRow((row,n)=>row.eachCell((cell,i)=>{
    const head=n===1,highlight=i>1 && differences.includes(columns[i-2]);
    cell.font={name:"Vazirmatn",size:12,bold:head||i===1,color:{argb:head?"FFFFFFFF":i===1?"FF174E83":"FF20344C"}};
    cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:head?(highlight?"FF2666A9":"FF173D60"):highlight?"FFE6F1FF":n%2?"FFF2F6FA":"FFFFFFFF"}};
    cell.alignment={horizontal:"center",vertical:"middle",wrapText:true,readingOrder:i===1||!columns.length?"rtl":"ltr"};
    cell.border={bottom:{style:"thin",color:{argb:"FFDCE6EF"}}};
  }));
  return book.xlsx.writeBuffer();
}
