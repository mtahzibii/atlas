import ExcelJS from "exceljs";
import { brandReport } from "@/lib/report-header";
import { jalaliDate } from "../../lib/date";
import { statusNames } from "./policy";
type ExportPart = { serial: string; testedAt: Date | string; result: string; status: string; notes: string; installedUnitLabel: string | null; partModel: { name: string; partNumber: string; category: { name: string } }; createdBy: { displayName: string }; batch: { code: string } };
export async function testedPartsWorkbook(items: ExportPart[]) {
  const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("قطعات تست‌شده", { views: [{ rightToLeft: true }] });
  sheet.columns = [{ header: "سریال", key: "serial", width: 30 }, { header: "دسته", key: "category", width: 22 }, { header: "مدل", key: "model", width: 35 }, { header: "پارت‌نامبر", key: "pn", width: 30 }, { header: "تاریخ تست", key: "date", width: 25 }, { header: "ثبت‌کننده", key: "user", width: 24 }, { header: "نتیجه", key: "result", width: 14 }, { header: "وضعیت", key: "status", width: 24 }, { header: "گروه", key: "batch", width: 24 }, { header: "دستگاه", key: "unit", width: 26 }, { header: "توضیحات", key: "notes", width: 40 }];
  for (const part of items) sheet.addRow({ serial: part.serial, category: part.partModel.category.name, model: part.partModel.name, pn: part.partModel.partNumber, date: jalaliDate(part.testedAt), user: part.createdBy.displayName, result: part.result === "PASS" ? "قبول" : "رد", status: statusNames[part.status], batch: part.batch.code, unit: part.installedUnitLabel ?? "", notes: part.notes });
  sheet.autoFilter = { from: "A1", to: "K1" }; sheet.getRow(1).font = { bold: true };
  brandReport(sheet);
  return workbook.xlsx.writeBuffer();
}
