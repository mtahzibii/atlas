"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {PaginatedTable} from "@/components/ui/pagination";
import {askDecision} from "@/components/decision-dialog";
import {requestJson} from "@/modules/auth/client";
import { ProductionStatus } from "@/modules/production/status-badge";
import {unitStatusNames} from "@/modules/production/policy";
import {persianDigits} from "@/lib/date";
import type {deviceWorkflows} from "./device-workflows";

const url="/api/admin/device-workflows";
const modes:Record<string,string>={all:"همه",legacy:"قدیمی",converted:"منتقل‌شده",native:"جدید"};
type Row=Awaited<ReturnType<typeof deviceWorkflows>>[number];

export function DeviceWorkflows(){
  const [rows,setRows]=useState<Row[]>([]);
  const [filter,setFilter]=useState("all"),[query,setQuery]=useState("");
  const [busy,setBusy]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("");
  useEffect(()=>{
    let active=true;
    requestJson(url).then(data=>{if(active)setRows(data)}).catch(e=>{if(active)setError(e.message)})
      .finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
  },[]);
  const term=persianDigits(query.trim()).toLowerCase();
  const shown=rows.filter(r=>(filter==="all"||filter===r.mode)&&
    persianDigits([r.number,r.model,r.customer].join(" ")).toLowerCase().includes(term));
  async function convert(row:Row){
    if(!await askDecision("دستگاه "+persianDigits(row.number)+" ("+row.model+") از وضعیت «"+unitStatusNames[row.status]+"» به «در انتظار شروع» منتقل شود؟ مراحل و چک‌لیست‌های قالب جاری از ابتدا اجرا می‌شوند. سوابق قبلی و فهرست قطعات حفظ می‌شوند. این انتقال برگشت‌پذیر نیست."))return;
    setBusy(true);setError("");setNotice("");
    try{
      await requestJson(url,"POST",{id:row.id,revision:row.revision});
      setRows(list=>list.map(r=>r.id===row.id?{...r,eligible:false,mode:"converted",status:"WAITING"}:r));
      setNotice("گردش جدید دستگاه "+persianDigits(row.number)+" ایجاد شد.");
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  return <section className="space-y-4">
    <h2 className="font-bold">گردش تولید دستگاه‌ها</h2>
    <p className="text-sm leading-7 text-muted-foreground">برای بازبینی تولید یک دستگاه قدیمی، آن را به گردش جدید منتقل کنید. دستگاه‌های جدید از ابتدا با قالب جاری ثبت می‌شوند.</p>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-1">{Object.entries(modes).map(([key,title])=>
        <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}
          className="rounded-lg px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground">
          {title}‌ ({persianDigits(rows.filter(r=>key==="all"||r.mode===key).length)})
        </button>)}</div>
      <Input aria-label="جستجوی دستگاه" className="max-w-sm" placeholder="شناسه تولید، مدل یا مشتری" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    {error&&<p role="alert" className="text-destructive">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <PaginatedTable key={filter+query} head={<thead><tr>{["شناسه تولید","مدل","مشتری","وضعیت","گردش","عملیات"].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead>}
      empty={<tr><td className="p-6 text-center" colSpan={6}>{busy?"در حال دریافت دستگاه‌ها…":"دستگاهی پیدا نشد."}</td></tr>}
      rows={shown.map(r=><tr key={r.id} className="border-t border-border [&>td]:p-3">
        <td>{persianDigits(r.number)}</td><td><bdi>{r.model}</bdi></td><td>{r.customer||"—"}</td>
        <td><ProductionStatus status={r.status}/></td><td>{modes[r.mode]}</td>
        <td>{r.eligible?<Button compact variant="outline" disabled={busy} onClick={()=>convert(r)}>انتقال به گردش جدید</Button>:
          <Link className="text-primary underline" href={"/units/"+r.id}>مشاهده دستگاه</Link>}</td>
      </tr>)}/>
  </section>;
}
