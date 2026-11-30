import type ExcelJS from "exceljs";
import { jalaliDate } from "./date";
export function reportDate(){return new Intl.DateTimeFormat("fa-IR",{weekday:"long",year:"numeric",month:"long",day:"numeric",timeZone:"Asia/Tehran"}).format(new Date());}
export function brandReport(sheet: ExcelJS.Worksheet){
  const columns=sheet.columnCount;
  sheet.insertRows(1,[["HPDS | شرکت پردازش و ذخیره سازی سریع داده"],["واحد تولید"],[`${sheet.name} — ${reportDate()}`]]);
  for(let i=1;i<=3;i++){sheet.mergeCells(i,1,i,columns);const row=sheet.getRow(i);row.height=25;row.font={bold:true,color:{argb:i===1?"FFFFFFFF":"FF182230"},size:i===1?15:11};row.alignment={horizontal:"center",vertical:"middle"};if(i===1)row.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF276E65"}};}
  sheet.getRow(4).font={bold:true};sheet.getRow(4).fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFE9F3F1"}};
  sheet.views=[{rightToLeft:true,state:"frozen",ySplit:4}];sheet.autoFilter={from:{row:4,column:1},to:{row:4,column:columns}};
}
