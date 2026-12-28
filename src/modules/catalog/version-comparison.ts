import { technicalSpec } from "@/modules/catalog/technical-spec";
import type { BomSnapshotRow as Row } from "./schemas";

export function componentName(row:Row) {
  return [technicalSpec(row) || (!row.partNumber ? "انتخاب در تولید" : ""),row.partNumber].filter(Boolean).join(" · ");
}

export const changeLabels={
  added:"افزوده شده", removed:"حذف شده", model:"تغییر مدل", quantity:"تغییر تعداد",
  both:"تغییر مدل و تعداد", details:"تغییر مشخصات", same:"بدون تغییر"
};
type Change=keyof typeof changeLabels;
export type ComponentChange={category:string;before?:Row;after?:Row;change:Change};

function identity(row:Row) {
  return row.partModelId || row.partNumber || componentName(row).split(" · ")[0].trim().toLowerCase();
}
function details(row:Row) {
  return JSON.stringify([row.optional,row.variable,technicalSpec(row),[...row.alternativeIds].sort()]);
}

export function compareComponents(before:Row[],after:Row[]) {
  const result:ComponentChange[]=[];
  for(const category of new Set([...before,...after].map(r=>r.categoryName))){
    const left=before.filter(r=>r.categoryName===category);
    const right=after.filter(r=>r.categoryName===category);
    const pairs=new Map<number,Row>();
    // Match unchanged duplicates first so a different row order never implies a replacement.
    for(const match of [
      (a:Row,b:Row)=>identity(a)===identity(b)&&a.quantity===b.quantity&&details(a)===details(b),
      (a:Row,b:Row)=>identity(a)===identity(b)
    ]){
      left.forEach((a,i)=>{
        if(pairs.has(i))return;
        const j=right.findIndex(b=>match(a,b));
        if(j>=0)pairs.set(i,right.splice(j,1)[0]);
      });
    }
    if(left.length-pairs.size===1 && right.length===1)
      pairs.set(left.findIndex((_,i)=>!pairs.has(i)),right.shift()!);
    left.forEach((a,i)=>{
      const b=pairs.get(i);
      const change:Change=!b?"removed":identity(a)!==identity(b)?(a.quantity!==b.quantity?"both":"model"):
        a.quantity!==b.quantity?"quantity":details(a)!==details(b)?"details":"same";
      result.push({category,before:a,after:b,change});
    });
    for(const b of right)result.push({category,after:b,change:"added"});
  }
  return result;
}

export function comparisonValues({category,before,after,change}:ComponentChange){
  function values(row?:Row){
    if(!row)return ["—","—"];
    const extra=[row.optional?"اختیاری":"",row.variable?"انتخاب در تولید":"",
      ...(row.alternatives??[]).map(a=>"جایگزین "+a.partNumber)].filter(Boolean);
    return [[componentName(row),...extra].join("\n"),row.quantity];
  }
  return [category,...values(before),...values(after),changeLabels[change]];
}
