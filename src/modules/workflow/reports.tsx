"use client";
import { useSearchParams } from "next/navigation";
import { PaginatedTable } from "@/components/ui/pagination";
import { LoadingState } from "@/components/ui/loading-state";
import {useEffect,useState} from "react";
import {ExportButtons} from "@/components/export-buttons";
import {Button} from "@/components/ui/button";
import {ProductionWorkspace} from "@/modules/production/workspace";
import {TestedPartsWorkspace} from "@/modules/tested-parts/workspace";
import {DatePicker} from "@/components/date-picker";
import {requestJson} from "@/modules/auth/client";
import {persianDigits} from "@/lib/date";

type Report={generatedAt:string;generatedAtIso:string;rows:{section:string;label:string;value:number}[]};
function SummaryReport(){
  const [from,setFrom]=useState(""),[to,setTo]=useState(""),[query,setQuery]=useState(""),[loaded,setLoaded]=useState<{query:string;value:Report}|null>(null),[error,setError]=useState("");
  useEffect(()=>{let active=true;setLoaded(null);setError("");void requestJson(`/api/workflow/reports?${query}`).then(r=>{if(active)setLoaded({query,value:r});}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[query]);
  const data = loaded?.query === query ? loaded.value : null;
  const applied = new URLSearchParams(query);
  const dateRange = [applied.get("from"), applied.get("to")].map(value => value ? persianDigits(value) : "بدون محدودیت");
  const reset = () => { setFrom(""); setTo(""); setQuery(""); };
  return <div className="flex flex-col gap-6"><form className="panel atlas-filter flex flex-wrap items-end gap-3 p-4 print:hidden" onSubmit={e=>{e.preventDefault();setQuery(from || to ? new URLSearchParams({from,to}).toString() : "");}}><div className="w-full sm:w-40"><DatePicker compact label="از تاریخ" value={from} onChange={setFrom}/></div><div className="w-full sm:w-40"><DatePicker compact label="تا تاریخ" value={to} onChange={setTo}/></div><Button type="submit">اعمال بازه</Button>{query && <Button type="button" variant="reset" onClick={reset}>پاک کردن بازه</Button>}</form><p className="text-xs text-muted-foreground">بازه بر اساس تاریخ ثبت سفارش و دستگاه، تاریخ تست و نصب قطعات محاسبه می‌شود. آمار مراحل مربوط به آخرین گردش دستگاه‌های این بازه است.</p>{error&&<p role="alert" className="text-danger">{error}</p>}{!data&&!error&&<LoadingState message="در حال دریافت گزارش…"/>}{data&&<><div className="panel flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-xs"><span>بازه اعمال‌شده · {dateRange.join(" تا ")}</span><span>تهیه‌شده · {data.generatedAt}، {new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" }).format(new Date(data.generatedAtIso))}</span><span>{persianDigits(data.rows.length)} ردیف گزارش</span><ExportButtons excelHref={"/api/workflow/reports/export?" + query} pdfHref={"/api/workflow/reports/pdf?" + query}/></div>{!data.rows.some(row => row.value > 0) && <p role="status" className="rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">در این بازه داده‌ای برای گزارش ثبت نشده است.{query && <Button type="button" variant="ghost" onClick={reset}>نمایش همه تاریخ‌ها</Button>}</p>}<div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{data.rows.slice(0,4).map(r=><div key={r.label} className="panel p-5"><p className="text-sm text-muted-foreground">{r.label}</p><strong className="mt-3 block text-3xl text-primary">{persianDigits(r.value)}</strong></div>)}</div><div className="grid gap-4 lg:grid-cols-2">{[...new Set(data.rows.map(r=>r.section))].map(section=><section className="panel p-5" key={section}><h2 className="mb-4 font-bold">{section}</h2><PaginatedTable className="w-full text-sm" head={null} rows={data.rows.filter(r=>r.section===section).map(r=><tr className="border-t border-border" key={r.label}><td className="py-3">{r.label}</td><td className="py-3 text-left font-bold tabular-nums">{persianDigits(r.value)}</td></tr>)} /></section>)}</div></>}</div>;
}

export function ReportsWorkspace(){
  const selectedTab = useSearchParams().get("reportTab");
  const tab = selectedTab === "orders" || selectedTab === "units" || selectedTab === "parts" ? selectedTab : "summary";
  function setTab(id: string) {
    window.history.replaceState(null, "", "/reports?reportTab=" + id);
  }
  return <section className="flex min-w-0 flex-col gap-6"><header><h1 className="text-3xl font-bold">گزارش‌ها</h1><p className="mt-2 text-sm text-muted-foreground">آمار تولید، گزارش سفارش‌های تولید، دستگاه‌ها و نتایج تست قطعات با فیلتر و خروجی Excel و PDF.</p></header><nav aria-label="انواع گزارش" className="atlas-section-nav print:hidden">{[["summary","آمار تولید"],["orders","سفارش‌های تولید"],["units","دستگاه‌ها"],["parts","قطعات تست‌شده"]].map(([id,label])=><Button key={id} variant={id===tab?"default":"outline"} aria-pressed={id===tab} onClick={()=>setTab(id)}>{label}</Button>)}</nav>{tab==="summary"?<SummaryReport/>:tab==="parts"?<TestedPartsWorkspace report/>:<ProductionWorkspace key={tab} report kind={tab==="orders"?"orders":"units"}/>}</section>;
}
