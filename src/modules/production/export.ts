import ExcelJS from "exceljs";
import { brandReport } from "@/lib/report-header";
import { AppError } from "@/lib/http";
import { listProduction } from "./service";
import { orderStatusNames, unitStatusNames } from "./policy";
export async function exportProduction(kind: "orders" | "units", filters: unknown) {
  const data = await listProduction(kind, filters, true);
  if (data.total > 10000) throw new AppError("برای خروجی فیلترها را به حداکثر ۱۰۰۰۰ رکورد محدود کنید.",413);
  const book = new ExcelJS.Workbook(), sheet=book.addWorksheet(kind==="orders"?"سفارش‌های مشتریان":"دستگاه‌ها",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});
  const priority:Record<string,string>={LOW:"کم",NORMAL:"عادی",HIGH:"زیاد",URGENT:"فوری"};
  sheet.addRow(kind==="orders"?["نام مشتری","شناسه مشتری","تعداد دستگاه تخصیص‌یافته","مدل محصول","اولویت","وضعیت"]:["نوع دستگاه","شناسه دستگاه","مشتری","مدل محصول","وضعیت"]);
  for(const row of data.items){if("unitCount" in row)sheet.addRow([row.customer?.name??"بدون مشتری",row.customer?.code??"",row.unitCount,row.productModels.join("، "),priority[row.priority],orderStatusNames[row.status]]);else{const model=row.productSnapshot as {family:string;partNumber:string};sheet.addRow([model.family,row.identifier,row.customer?.name??"بدون مشتری",model.partNumber,unitStatusNames[row.status]]);}}
  sheet.getRow(1).font={bold:true};sheet.columns.forEach(c=>{c.width=28;});sheet.autoFilter={from:"A1",to:kind==="orders"?"F1":"E1"};
  brandReport(sheet);return new Response(new Uint8Array(await book.xlsx.writeBuffer()),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":`attachment; filename="${kind}.xlsx"`,"Cache-Control":"private, no-store"}});
}
