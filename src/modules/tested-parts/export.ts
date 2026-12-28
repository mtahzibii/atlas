import ExcelJS from "exceljs";
import { brandReport } from "@/lib/report-header";
import { getDb } from "@/lib/db";
import { jalaliDate, persianDigits } from "../../lib/date";
import { statusNames } from "./policy";
type ExportPart = { serial: string; testedAt: Date | string; result: string; status: string; notes: string; installedUnit?: { identifierSequence: number } | null; installedUnitLabel: string | null; partModel: { name: string; partNumber: string; category: { name: string } }; createdBy: { displayName: string }; batch: { code: string } };
export async function testedPartsWorkbook(items: ExportPart[], filters: Record<string, string> = {}) {
  const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("قطعات تست‌شده", { views: [{ rightToLeft: true }] });
  sheet.columns = [{ header: "سریال", key: "serial", width: 30 }, { header: "دسته", key: "category", width: 22 }, { header: "مدل", key: "model", width: 35 }, { header: "پارت‌نامبر", key: "pn", width: 30 }, { header: "تاریخ تست", key: "date", width: 25 }, { header: "ثبت‌کننده", key: "user", width: 24 }, { header: "نتیجه", key: "result", width: 14 }, { header: "وضعیت", key: "status", width: 24 }, { header: "گروه", key: "batch", width: 24 }, { header: "دستگاه", key: "unit", width: 26 }, { header: "توضیحات", key: "notes", width: 40 }, { header: "شناسه تولید", key: "sequence", width: 18 }];
  for (const part of items) sheet.addRow({ serial: part.serial, category: part.partModel.category.name, model: part.partModel.name, pn: part.partModel.partNumber, date: jalaliDate(part.testedAt), user: part.createdBy.displayName, result: part.result === "PASS" ? "قبول" : "رد", status: statusNames[part.status], batch: part.batch.code, unit: part.installedUnitLabel ?? "", sequence: part.installedUnit?.identifierSequence ?? "", notes: part.notes });
  sheet.autoFilter = { from: "A1", to: "L1" }; sheet.getRow(1).font = { bold: true };
  const [category, model, user] = await Promise.all([
    filters.categoryId ? getDb().partCategory.findUnique({ where: { id: filters.categoryId }, select: { name: true } }) : null,
    filters.partModelId ? getDb().partModel.findUnique({ where: { id: filters.partModelId }, select: { partNumber: true } }) : null,
    filters.createdById ? getDb().user.findUnique({ where: { id: filters.createdById }, select: { displayName: true } }) : null,
  ]);
  brandReport(sheet, { count: items.length, filters: [
    filters.q?.trim() && "جست‌وجو " + filters.q.trim(),
    filters.categoryId && "دسته " + (category?.name ?? filters.categoryId),
    filters.partModelId && "مدل " + (model?.partNumber ?? filters.partModelId),
    filters.createdById && "ثبت‌کننده " + (user?.displayName ?? filters.createdById),
    filters.status && "وضعیت " + statusNames[filters.status],
    filters.result && "نتیجه " + (filters.result === "PASS" ? "قبول" : "رد"),
    filters.from && "از تاریخ " + persianDigits(filters.from),
    filters.to && "تا تاریخ " + persianDigits(filters.to),
  ].filter(Boolean) });
  return workbook.xlsx.writeBuffer();
}
