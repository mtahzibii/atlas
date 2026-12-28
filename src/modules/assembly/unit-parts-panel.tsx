"use client";
import { modelDisplay } from "./model-display";
import {PaginatedTable} from "@/components/ui/pagination";
import {nodeLabels,suggestedNode,partNumberText,type PartNode} from "./nodes";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { PlanEditor } from "./plan-editor";
import { Check, List, Pencil, X } from "lucide-react";
import { serialSchema } from "../tested-parts/policy";
import type { AssemblyData } from "./types";
export function UnitPartsPanel({ unitId, onChanged }: { unitId: string; onChanged?: () => Promise<void> }) {
  const [data, setData] = useState<AssemblyData | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false);
  const [edits,setEdits]=useState<Record<string,string>>({});
  function closeEdit(key:string){
    setEdits(current=>{const next={...current};delete next[key];return next;});
  }
  useEffect(()=>{setEdits({});},[unitId]);
  const version=useRef(0);
  const load = useCallback(async () => { const v = ++version.current; const value = await requestJson(`/api/assembly/units/${unitId}`); if (v === version.current) { setData(value);  } }, [unitId]);
  useEffect(() => { setData(null); void load().catch(e => setError((e as Error).message)); return () => { version.current++; }; }, [load]);
  async function run(path: string, body: unknown) { setBusy(true); setError(""); setNotice(""); try { const result = await requestJson(path, "POST", body); await load(); window.dispatchEvent(new Event("atlas-approvals")); await onChanged?.(); setNotice(result.pending ? "درخواست تغییر قطعه برای تأیید ارسال شد." : result.warnings ? `ثبت انجام شد؛ ${persianDigits(result.warnings)} قطعه بدون سابقه تست نصب شد.` : "عملیات قطعات و تاریخچه ثبت شد."); } catch (e) { setError((e as Error).message); throw e; } finally { setBusy(false); } }
  const locked = !!data?.unit.partsLockedAt || ["WAREHOUSE", "DELIVERED"].includes(data?.unit.status ?? "");
  const stopped = ["PAUSED", "CANCELLED"].includes(data?.unit.status ?? "");

  const serialHref="/units/"+unitId+"?tab=parts&entry=serial";
  const active=new Map(data?.components.filter(c=>!c.removedAt).map(c=>[c.rowKey+":"+c.slot,c]));
  const rows=data?.plan.rows.flatMap(row=>Array.from({length:row.quantity},(_,slot)=>{
    const key=row.key+":"+slot;
    const component=active.get(key);
    const snapshot=component?.snapshot as {node?:PartNode;partNumber?:string;partName?:string}|undefined;
    const node=snapshot?.node??row.node??suggestedNode(row.quantity,slot);
    const {name,number}=modelDisplay(row,snapshot);
    return {key,slot,row,component,node,name:name||row.categoryName,model:number};
  }))??[];
  const groups = new Map<string, typeof rows>();
  for (const item of rows) {
    const id = JSON.stringify([item.row.key, item.name, item.model]);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
  }
  const pending=data?.stagePending || data?.changes.some(c=>c.status==="PENDING" && c.baseVersion===data.plan.version);
  useEffect(()=>{
    if(!pending || busy)return;
    const refresh=()=>{if(!document.hidden)void load().catch(e=>setError(e.message));};
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[pending,busy,load]);
  return <section className="panel min-w-0 space-y-4 p-3 sm:p-5 [&>div[role=region]]:rounded-xl [&>div[role=region]]:border [&>div[role=region]]:border-border">
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {notice && <Toast message={notice}/>}
    {!data && !error && <LoadingState message="در حال دریافت قطعات دستگاه…"/>}
    {data && (editing ?
      <PlanEditor data={data.draft ? {...data,plan:{...data.plan,rows:data.draft.rows}} : data} busy={busy} save={async body => {
        const draft = body.rows.length>0 && !body.approve && !locked && !["WAREHOUSE","DELIVERED"].includes(data.unit.status);
        await run("/api/assembly/units/"+unitId+"/plan",{...body,draft});
        if(draft || body.approve && !locked) window.location.assign(serialHref); else setEditing(false);

      }} cancel={()=>setEditing(false)}/> : <>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><List size={21} aria-hidden/></span>
          <div><h2 className="text-lg font-bold">لیست قطعات دستگاه</h2>
            <p className="mt-1 text-[10px] tracking-widest text-muted-foreground">LOM</p>
          </div>
        </div>
        <div className="ms-auto flex flex-wrap items-center gap-3">
        {pending && <span role="status" className="rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-950">در انتظار تأیید</span>}
        {data.canManage && !stopped && !pending && <div className="flex gap-2">
          <Button compact disabled={busy || !!Object.keys(edits).length} onClick={()=>setEditing(true)}><Pencil size={15} aria-hidden/>ویرایش قطعات</Button>

        </div>}
          <span className="rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary">{persianDigits(groups.size)} مورد</span>
        </div>
      </header>
      <PaginatedTable showAll key={unitId} className="w-full min-w-[640px] text-right text-sm [&_td]:px-4 [&_td]:py-2.5 [&_th]:px-4 [&_th]:py-3"
        head={<thead className="whitespace-nowrap border-b border-border bg-indigo-50/60 text-xs text-slate-600 [&_th]:font-medium">
          <tr><th scope="col">نام قطعه</th><th scope="col" className="text-left">پارت نامبر</th>
            <th scope="col" className="w-20 text-center">تعداد</th><th scope="col" className="text-left">سریال‌ها</th></tr>
        </thead>}
        rows={Array.from(groups, ([id, items]) => {
          const {name,model,row} = items[0];
          const noSerial = row.serialPolicy==="NONE" && items.every(i=>!i.component?.physicalPart?.serial);
          return <tr key={id} className="border-b border-border last:border-0 even:bg-slate-50/60 transition-colors hover:bg-primary/5 focus-within:bg-primary/5">
            <th scope="row" className="font-medium"><bdi>{name}</bdi></th>
            <td dir="ltr" className="text-left font-mono text-[13px] text-muted-foreground"><bdi>{partNumberText(model)}</bdi></td>
            <td className="text-center">{persianDigits(items.length)}</td>
            <td className="text-left">
              {noSerial ? <span className="text-xs text-muted-foreground">فاقد شماره سریال</span> : items.map((item,index)=>{
                const {component:c,key,node}=item, serial=c?.physicalPart?.serial;
                const title=name+(items.length>1?" "+persianDigits(index+1):"");
                const test=c?.physicalPart?.testedPart||c?.testVerified;
                const status=serial?(test?"ثبت‌شده · تست شده":"ثبت‌شده · تست نشده"):"ثبت نشده";
                return <div key={key} className="flex min-h-6 items-center justify-end gap-2">
                  {data.unit.dual&&<bdi className="whitespace-nowrap rounded bg-muted px-1.5 text-xs">{nodeLabels[node]}</bdi>}
                  {Object.hasOwn(edits,key)?null:serial?<a aria-label={serial} title={status} className="inline-flex items-center gap-2 font-mono text-[13px] text-slate-700 hover:text-primary hover:underline" href={"/serials?serial="+encodeURIComponent(serial)}>
                    <span className={test?"size-1.5 rounded-full bg-success":"size-1.5 rounded-full bg-amber-500"}><span className="sr-only">{status}</span></span><bdi>{serial}</bdi>
                  </a>:<span title={status} className="text-muted-foreground">—</span>}
              {row.serialPolicy!=="NONE" && data.canManage && (Object.hasOwn(edits,key) ?
                <form className="mt-1 flex items-center gap-1" onSubmit={async e=>{
                  e.preventDefault();
                  if(busy)return;
                  try {
                    const value=serialSchema.parse(edits[key]);
                    if(c)await run("/api/assembly/components/"+c.id,{expectedRevision:data.unit.revision,action:"CORRECT",partModelId:c.partModelId,serial:value,reasonCode:"SCAN_CORRECTION",reason:"اصلاح سریال قطعه",disposition:"FREE"});
                    else await run("/api/assembly/units/"+unitId+"/install",{expectedRevision:data.unit.revision,entries:[{rowKey:row.key,slot:item.slot,partModelId:row.partModelId,serial:value,node:data.unit.dual?node:undefined}]});
                    closeEdit(key);
                  }catch{/* run displays the error */}
                }}>
                  <input autoFocus aria-invalid={!!edits[key]&&!serialSchema.safeParse(edits[key]).success} disabled={busy} dir="ltr" aria-label={"سریال "+title} className="h-9 w-40 rounded-md border px-2 text-sm" value={edits[key]}
                    onKeyDown={e=>{if(e.key==="Escape")closeEdit(key);}}
                    onChange={e=>setEdits({...edits,[key]:e.target.value})}/>
                  <button className="inline-flex items-center gap-1 rounded-lg bg-primary px-2 py-1.5 text-xs text-white transition-colors hover:bg-primary/90 disabled:opacity-50" aria-label="ذخیره سریال" disabled={busy||!serialSchema.safeParse(edits[key]).success||serialSchema.safeParse(edits[key]).data===serial}><Check size={14}/>ذخیره</button>
                  <button type="button" disabled={busy} className="p-2" aria-label="انصراف" onClick={()=>closeEdit(key)}><X size={16}/></button>
                  {edits[key]&&!serialSchema.safeParse(edits[key]).success&&<small role="alert" className="text-danger">سریال معتبر نیست.</small>}
                </form> :
                <button type="button" className="ms-1 inline-flex size-7 items-center justify-center rounded-lg align-middle text-primary transition-colors hover:bg-primary/10 hover:text-primary disabled:opacity-40"
                  aria-label={"ویرایش سریال "+title} disabled={busy||locked||stopped||pending}
                  onClick={()=>{if(!c && !row.partModelId){if(Object.keys(edits).length){setError("ابتدا ویرایش سریال‌ها را ذخیره یا لغو کنید.");return;}setEditing(true);return;}setEdits({...edits,[key]:serial??""});}}><Pencil size={14}/></button>)}
                </div>;
              })}
            </td>
          </tr>;
        })}/>
      {!rows.length&&<p className="p-4 text-center text-sm text-muted-foreground">قطعه‌ای برای این دستگاه تعریف نشده است.</p>}


    </>)}
  </section>;
}
