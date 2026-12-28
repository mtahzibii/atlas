import { unitParts } from "./service";
import { dispositionNames } from "./policy";
import type { PlanRow } from "./policy";
import { nodeLabels, type PartNode } from "./nodes";
import { persianDigits } from "@/lib/date";
import { ReviewActions } from "./review-actions";

type Proposed = PlanRow & { componentEdit?:{componentId:string;action:string;partModelId?:string;serial:string;disposition:keyof typeof dispositionNames}; proposedEntries?: {serial:string;node?:PartNode;partModelId:string}[] };

export async function PartsReview({unitId,id,by,productionId}:{unitId:string;id:string;by:string;productionId:number}) {
  const data=await unitParts(unitId);
  const change=data.changes.find(c=>c.id===id && c.status==="PENDING");
  if(!change || !data.canApprove) return <p>درخواست برای بررسی در دسترس نیست.</p>;
  const proposed=change.rows as unknown as Proposed[];
  const previous=new Map(data.plan.rows.map(row=>[row.key,row]));
  const next=new Map(proposed.map(row=>[row.key,row]));
  const models=new Map(data.models.map(m=>[m.id,m.partNumber]));
  const label=(r:PlanRow)=>[r.categoryName,r.manualPartNumber || r.partNumber || models.get(r.partModelId??"") || "—",
    "تعداد "+persianDigits(r.quantity),r.node && nodeLabels[r.node],r.optional?"اختیاری":"الزامی"].filter(Boolean).join(" · ");
  const keys=Array.from(new Set([...previous.keys(),...next.keys()]));
  const stale=change.baseVersion!==data.plan.version;
  return <article className="panel space-y-4 p-5 text-sm leading-7">
    <h2 className="text-base font-bold">{by} برای قطعات دستگاه {persianDigits(productionId)} درخواست تغییر داده است.</h2>
    <p className="whitespace-pre-wrap break-words">{change.reason}</p>
    <ul className="divide-y divide-border">{keys.map(key=>{
      const before=previous.get(key),after=next.get(key);
      const edit=after?.componentEdit;
      if(edit){
        const component=data.components.find(c=>c.id===edit.componentId);
        const snapshot=component?.snapshot as {node?:PartNode;partNumber?:string;serial?:string}|undefined;
        return <li key={key} className="py-2">
          <strong>{edit.action==="REMOVE"?"خروج":edit.action==="REPLACE"?"تعویض":"اصلاح"} · {after?.categoryName} {snapshot?.node && nodeLabels[snapshot.node]}</strong>
          <p>فعلی · <bdi>{snapshot?.partNumber||"—"} · {component?.physicalPart?.serial||snapshot?.serial||"بدون سریال"}</bdi></p>
          {edit.action!=="REMOVE"&&<p>پیشنهادی · <bdi>{models.get(edit.partModelId??"")||"—"} · {edit.serial||"بدون سریال"}</bdi></p>}
          <p>وضعیت قطعه قبلی · {dispositionNames[edit.disposition]}</p>
        </li>;
      }
      const entries=after?.proposedEntries??[];
      const same=before && after && label(before)===label(after) && before.partModelId===after.partModelId;
      if(same && !entries.length)return null;
      return <li key={key} className="py-2">
        <strong>{!before?"افزودن قطعه":!after?"حذف قطعه":same?"ثبت قطعه":"تغییر قطعه"}</strong>
        {before&&!same&&<p className="text-muted-foreground">فعلی · <bdi>{label(before)}</bdi></p>}
        {after&&<p>پیشنهادی · <bdi>{label(after)}</bdi></p>}
        {entries.map((e,i)=><p key={i} className="text-xs leading-6">{e.node && nodeLabels[e.node]} <bdi>{models.get(e.partModelId)}</bdi> · <bdi>{e.serial||"بدون سریال"}</bdi></p>)}
      </li>;
    })}</ul>
    {!proposed.some(r=>r.componentEdit)&&<details><summary className="cursor-pointer text-primary">فهرست کامل پیشنهادی</summary>
      {proposed.map(row=><p key={row.key}><bdi>{label(row)}</bdi></p>)}
    </details>}
    <ReviewActions id={id} revision={data.unit.revision} stale={stale}/>
  </article>;
}
