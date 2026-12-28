import ExcelJS from "exceljs";
import { brandReport } from "@/lib/report-header";
import { AppError } from "@/lib/http";
import { getDb } from "@/lib/db";
import { listProduction } from "./service";
import { orderStatusNames, unitStatusNames } from "./policy";
export async function exportProduction(kind: "orders" | "units", filters: Record<string, string>) {
  const data = await listProduction(kind, filters, true);
  if (data.total > 10000) throw new AppError("برای خروجی فیلترها را به حداکثر ۱۰۰۰۰ رکورد محدود کنید.",413);
  const book = new ExcelJS.Workbook(), sheet=book.addWorksheet(kind==="orders"?"سفارش‌های تولید":"دستگاه‌ها",{views:[{rightToLeft:true,state:"frozen",ySplit:1}]});
  const priority:Record<string,string>={LOW:"کم",NORMAL:"عادی",HIGH:"زیاد",URGENT:"فوری"};
  sheet.addRow(kind==="orders"?["سفارش / هدف","شناسه سفارش","تعداد دستگاه تخصیص‌یافته","مدل محصول","اولویت","وضعیت"]:["شناسه تولید","نوع دستگاه","شناسه دستگاه","مشتری / هدف","مدل محصول","وضعیت","مرحله فعلی"]);
  for (const row of data.items) {
    if ("unitCount" in row) {
      sheet.addRow([row.customer?.name ?? row.purpose.name, row.number, row.unitCount,
        row.productModels.join("، ") || "—", priority[row.priority], orderStatusNames[row.status]]);
    } else {
      const model = row.productSnapshot as { family: string; partNumber: string };
      sheet.addRow([row.identifierSequence, model.family, row.identifier, row.customer?.name ?? row.purpose.name, model.partNumber,
        unitStatusNames[row.status], ["WAITING", "IN_PRODUCTION", "PAUSED", "RETURNED"].includes(row.status) ? row.workflowFocus?.title ?? "" : ""]);
    }
  }
  sheet.columns.forEach(column => { column.width = 28; });
  const db = getDb();
  const [customer, model, purpose] = await Promise.all([
    filters.customerId ? db.customer.findUnique({ where: { id: filters.customerId }, select: { name: true } }) : null,
    filters.productModelId ? db.productModel.findUnique({ where: { id: filters.productModelId }, select: { partNumber: true } }) : null,
    filters.purposeId ? db.productionPurpose.findUnique({ where: { id: filters.purposeId }, select: { name: true } }) : null,
  ]);
  const statusNames = kind === "orders" ? orderStatusNames : unitStatusNames;
  brandReport(sheet, { count: data.total, filters: [
    kind==="units" && filters.family?.trim() && "خانواده محصول " + filters.family.trim(),
    kind==="units" && filters.productionId?.trim() && "شناسه تولید " + filters.productionId.trim(),
    filters.q?.trim() && "جست‌وجو " + filters.q.trim(),
    filters.customerId && "مشتری " + (customer?.name ?? filters.customerId),
    filters.productModelId && "مدل " + (model?.partNumber ?? filters.productModelId),
    filters.purposeId && "هدف تولید " + (purpose?.name ?? filters.purposeId),
    filters.status && "وضعیت " + statusNames[filters.status],
  ].filter((value): value is string => !!value) });
  return new Response(new Uint8Array(await book.xlsx.writeBuffer()),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":`attachment; filename="${kind}.xlsx"`,"Cache-Control":"private, no-store"}});
}
