import { readFile } from "node:fs/promises";
import { parseProjectExcel, inspectImport } from "./excel";
import type { ImportPlan } from "./import-schema";

// Source facts only: do not infer missing quantities, models or chassis part numbers.
export function curateReferenceCatalog(source: ImportPlan) {
  const plan = structuredClone(source);
  const omitted: { source: string; product: string; category: string; reason: string }[] = [];
  plan.rows = plan.rows.filter(row => {
    const missing = !row.name || !row.partNumber || /[*?]/.test(row.partNumber) || !Number.isInteger(row.quantity) || row.quantity < 0;
    if (missing) {
      const reason = !row.partNumber || !row.name ? "نام یا پارت‌نامبر مشخص نشده" : /[*?]/.test(row.partNumber) ? "پارت‌نامبر الگو است و مدل دقیق مشخص نیست" : "تعداد مشخص یا عدد صحیح نیست";
      omitted.push({ source: row.source, product: row.productPartNumber, category: row.category, reason });
      plan.excluded.push(`${row.source}: ${row.category} — ${reason}`);
      return false;
    }
    if (row.alternativePartNumber && (!row.alternativeName || /[*?]/.test(row.alternativePartNumber))) {
      omitted.push({ source: row.source, product: row.productPartNumber, category: row.category, reason: "جایگزین ناقص وارد نشد؛ قطعه اصلی حفظ شد" });
      row.alternativeName = ""; row.alternativePartNumber = "";
    }
    return true;
  });
  for (const product of plan.products) {
    const controller = plan.rows.find(row => row.productPartNumber === product.partNumber && row.category === "RAID Controller");
    // The marketing sheet says 9361 only; do not infer the -8i variant without a component row.
    product.controllerModel = controller?.name ?? (/Broadcom\s+9361/i.test(product.description) ? "Broadcom 9361" : "");
  }
  const errors = inspectImport(plan).issues.filter(i => i.severity === "error");
  if (errors.length) throw new Error(`Reference catalog is inconsistent: ${JSON.stringify(errors)}`);
  const withoutList = plan.products.filter(p => !plan.rows.some(r => r.productPartNumber === p.partNumber)).map(p => p.partNumber);
  return { plan, omitted, withoutList };
}
export async function loadReferenceCatalog() {
  const [products, components] = await Promise.all([readFile("resources/catalog/products.xlsx"), readFile("resources/catalog/components.xlsx")]);
  return curateReferenceCatalog(await parseProjectExcel(products, components));
}
