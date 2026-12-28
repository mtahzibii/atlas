import ExcelJS from "exceljs";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/http";
import { brandReport } from "@/lib/report-header";
import { activeCustomers } from "./active-list";
import { customerFilters } from "./queries";

export async function customersWorkbook(params: URLSearchParams, maxRows: number) {
  const filters = customerFilters({ q: params.get("q"), status: params.get("status") });
  const {q,status}=filters;
  const customers=await getDb().$transaction(tx=>activeCustomers(tx,filters,params.get("sort"),0,maxRows+1));
  if (customers.length > maxRows) {
    throw new AppError("تعداد مشتریان از ظرفیت خروجی بیشتر است؛ فیلتر دقیق‌تری اعمال کنید.", 413);
  }

  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("فهرست مشتریان");
  sheet.addRow(["نام مشتری", "کد", "نام اختصاری", "حوزه فعالیت", "وضعیت", "تعداد سفارش‌ها", "تعداد دستگاه‌ها"]);
  for (const customer of customers) {
    sheet.addRow([
      customer.name, customer.code ?? "", customer.abbreviation, customer.activity,
      customer.active ? "فعال" : "غیرفعال",
      customer._count.productionOrders, customer._count.productionUnits,
    ]);
  }
  const widths = [36, 20, 20, 34, 16, 20, 20];
  sheet.columns.forEach((column, index) => { column.width = widths[index]; });
  brandReport(sheet, { count: customers.length, filters: [
    q && "جست‌وجو " + q,
    status && (status === "active" ? "مشتریان فعال" : "مشتریان غیرفعال"),
  ].filter(Boolean) });
  return book.xlsx.writeBuffer();
}
