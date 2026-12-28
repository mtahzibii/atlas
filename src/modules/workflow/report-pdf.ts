import ExcelJS from "exceljs";
import {readFile} from "node:fs/promises";
import {pdf} from "@/modules/checklists/pdf";
import {exportProduction} from "@/modules/production/export";
import {listTestedParts} from "@/modules/tested-parts/service";
import {testedPartsWorkbook} from "@/modules/tested-parts/export";
import {customersWorkbook} from "@/modules/customers/export";
import {exportReport} from "./report-service";
import {AppError} from "@/lib/http";

const escape=(v:unknown)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
// RPT-03: PDF uses the same filtered rows as Excel, with the locally embedded Persian font.
export async function reportPdf(params:URLSearchParams){
  const kind=params.get("kind")??"summary",filters=Object.fromEntries([...params].filter(([k,v])=>k!=="kind"&&v));
  let source:ArrayBuffer|Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];
  if(kind==="summary")source=await (await exportReport(params)).arrayBuffer();
  else if(kind==="orders"||kind==="units")source=await (await exportProduction(kind,filters)).arrayBuffer();
  else if(kind==="parts"){const {items}=await listTestedParts(filters,true);source=await testedPartsWorkbook(items, filters);}
  else if(kind==="customers")source=await customersWorkbook(params,1000);
  else throw new AppError("نوع گزارش معتبر نیست.");
  const book=new ExcelJS.Workbook();await book.xlsx.load(source as Parameters<typeof book.xlsx.load>[0]);const sheet=book.worksheets[0];
  if(sheet.rowCount>1004)throw new AppError("برای خروجی PDF فیلتر را به حداکثر هزار ردیف محدود کنید.",413);
  const rows:string[]=[];sheet.eachRow((row,i)=>{if(i<4)return;const tag=i===4?"th":"td";let cells="";for(let n=1;n<=sheet.columnCount;n++)cells+=`<${tag}>${escape(row.getCell(n).text)}</${tag}>`;rows.push(`<tr>${cells}</tr>`);});
  const font=await readFile("node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2");
  const html=`<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><style>@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,${font.toString("base64")});font-weight:100 900}body{font:11px Vazir,Vazirmatn,sans-serif;color:#182b42}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{padding:6px;border:1px solid #dce5ed;overflow-wrap:anywhere}th{background:#e9f3f1}header p{white-space:pre-line;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4 landscape;margin:10mm}</style><header style="border-bottom:2px solid #51A399;padding:8px;margin-bottom:12px"><strong>HPDS | شرکت پردازش و ذخیره سازی سریع داده</strong><div>واحد تولید</div><h1>${escape(sheet.name)}</h1><p>${escape(sheet.getCell("A3").text)}</p></header><table><thead>${rows[0]??""}</thead><tbody>${rows.slice(1).join("")}</tbody></table></html>`;
  return new Response(new Uint8Array(await pdf(html)),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=atlas-report.pdf","Cache-Control":"private, no-store"}});
}
