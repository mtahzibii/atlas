import { technicalSpec } from "@/modules/catalog/technical-spec";
import { persianDigits } from "@/lib/date";
import type { Bom, Product } from "./types";

export const mainColumns = ["Chassis","Motherboard","CPU","RAM","SSD for OS","RAID Controller","Minisas Card","iSCSI Card","FC Card","GPU"];

export function productMatrix(products: Product[], versions: Bom[], edition: string, overrides: Record<string,string> = {}) {
  const selected = new Map<string,Bom>();
  for (const bom of versions) {
    const requested = overrides[bom.productModelId] ?? edition;
    if (bom.customerId || bom.orderReference || (requested && bom.version !== Number(requested))) continue;
    const previous = selected.get(bom.productModelId);
    if (!previous || previous.version < bom.version) selected.set(bom.productModelId,bom);
  }
  return products.map(product => {
    const bom = selected.get(product.id);
    const cells = new Map<string,string[]>();
    for (const row of bom?.rows ?? []) {
      const name = technicalSpec(row) || (row.partNumber ? "" : "انتخاب در تولید");
      const label = [name,row.partNumber].filter(Boolean).join(" · ");
      const value = (row.quantity ? row.quantity+" × " : "") + label + (row.optional ? " (اختیاری)" : "");
      const items = cells.get(row.categoryName) ?? [];
      items.push(value);
      cells.set(row.categoryName,items);
    }
    const search = [product.partNumber,product.name,product.family,product.unitType,product.chassisBrand,product.controllerModel,
      ...Array.from(cells,([category,values])=>[category,...values].join(" "))].join(" ").toLowerCase();
    return { product, bom, cells, search };
  }).sort((a,b)=>a.product.partNumber.localeCompare(b.product.partNumber,"en",{numeric:true}));
}

const titles:Record<string,string>={"Minisas Card":"Mini-SAS","iSCSI Card":"iSCSI","FC Card":"FC","SSD for OS":"OS SSD"};
export const columnTitle=(key:string)=>titles[key]??key;
export const noDifferences="تفاوتی در قطعات ثبت‌شده دیده نشد.";
export const missingVersion=(edition:string)=>edition?"نسخه "+persianDigits(edition)+" برای این مدل ثبت نشده است.":"فاقد LOM";

export function differingColumns(rows:ReturnType<typeof productMatrix>,columns:string[]) {
  return columns.filter(key=>new Set(rows.map(r=>JSON.stringify([...(r.cells.get(key)??[])].sort()))).size>1);
}
