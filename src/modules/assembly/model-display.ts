import { technicalSpec } from "@/modules/catalog/technical-spec";
import { partNumberText } from "./nodes";
import type { PlanRow } from "./policy";

type Model = {id:string; categoryId:string; name:string; partNumber:string};
export function exactLomModel(row:PlanRow, models:Model[]) {
  const spec=technicalSpec(row).toLowerCase();
  if (!spec || row.partModelId) return;
  const matches=models.filter(m=>m.categoryId===row.categoryId &&
    [m.name,m.partNumber].some(s=>s.trim().toLowerCase()===spec));
  return matches.length===1 ? matches[0] : undefined;
}

export function modelDisplay(row:PlanRow, installed?:{partName?:string;partNumber?:string}, model?:Model) {
  const name=installed?.partName?.trim() || (row.partModelId===model?.id && row.partName?.trim()) ||
    model?.name?.trim() || technicalSpec(row) || row.manualPartNumber || "";
  const number=partNumberText(installed?.partNumber ?? model?.partNumber ?? row.manualPartNumber ?? row.partNumber);
  return {name,number};
}
