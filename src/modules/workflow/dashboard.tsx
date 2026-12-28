"use client";
import { LoadingState } from "@/components/ui/loading-state";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Clock3, Server, Users, CircuitBoard, ClipboardList, ArrowUpLeft, ChartNoAxesCombined } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader } from "@/components/ui/design";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { families } from "@/modules/catalog/schemas";
import type { DashboardData } from "./types";

const purposeColors = ["bg-blue-500", "bg-teal-500", "bg-indigo-400", "bg-amber-500", "bg-slate-400", "bg-rose-400", "bg-zinc-400"];
const shareFormat = new Intl.NumberFormat("fa-IR", {style: "percent", maximumFractionDigits: 1});
export function WorkflowDashboard({ version }: { version: string }) {
  const [data,setData]=useState<DashboardData|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),generation=useRef(0);
  const load=useCallback(async()=>{const v=++generation.current;setBusy(true);try{const result=await requestJson("/api/workflow/dashboard");if(v===generation.current){setData(result);setError("");}}catch(e){if(v===generation.current)setError((e as Error).message);}finally{if(v===generation.current)setBusy(false);}},[]);
  useEffect(()=>{void load();return()=>{generation.current++;};},[load]);
  const stats = families.map(family => ({
    family,
    produced: (data?.modelStats ?? []).reduce((total, model) =>
      model.family === family ? total + model.produced : total, 0)
  }));
  const maxCount = Math.max(1, ...stats.map(s => s.produced));
  const purposes = data?.purposeStats ?? [];
  const purposeTotal = purposes.reduce((total, purpose) => total + purpose.count, 0);
  const distribution = purposes.map((purpose, index) => ({
    ...purpose,
    color: purposeColors[index % purposeColors.length],
    share: purposeTotal ? purpose.count / purposeTotal : 0,
  }));
  return <section className="flex min-w-0 flex-col gap-6">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><div className="mt-1 flex items-center gap-2.5"><h1 className="text-2xl font-bold sm:text-3xl">داشبورد</h1><span dir="ltr" className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium tabular-nums text-primary">v{version}</span></div><p className="mt-1 text-sm text-muted-foreground">نمای کلی تولید، مشتریان و آخرین فعالیت‌ها</p></div><div className="flex items-center gap-2"><Button asChild variant="outline"><Link href="/reports"><ChartNoAxesCombined size={17}/>گزارش‌ها</Link></Button><Button variant="outline" aria-label="به‌روزرسانی آمار داشبورد" disabled={busy} onClick={()=>void load()}><RefreshCw size={17} aria-hidden className={busy?"animate-spin":""}/></Button></div></header>
    {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-danger">{error}</p>}
    {!data&&!error&&<LoadingState message="در حال دریافت آمار…"/>}
    {data&&<>
      <div className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-12 md:gap-4">
        <Link href="/units" className="relative col-span-2 flex min-h-64 flex-col justify-between overflow-hidden rounded-3xl border border-border bg-card p-6 text-foreground transition-shadow hover:shadow-md md:col-span-6 xl:p-8">
          <svg aria-hidden="true" viewBox="0 0 250 210" className="pointer-events-none absolute -left-2 top-1/2 w-[46%] max-w-64 -translate-y-1/2" fill="none">
            {[0,1,2].map(n=><path key={n} d="M5 130 116 84 245 126 136 179Z" transform={"translate(0 "+(n*13)+")"} stroke="#91abc8" opacity=".22"/>)}
            {[2,1,0].map(n=><g key={n} transform={"translate(12 "+(n*35+8)+")"}>
              <path d="M10 46 107 7 211 37 113 79Z" fill="#eef4fb" stroke="#91accb"/>
              <path d="M10 46 113 79V105L10 72Z" fill="#d7e5f4" stroke="#91accb"/>
              <path d="M113 79 211 37V63L113 105Z" fill="#c3d6ec" stroke="#91accb"/>
              {Array.from({length:9},(_,i)=><path key={i} transform={"translate("+(i*10)+" "+(i*3.2)+")"} d="M16 53 23 55V70L16 68Z" fill="#839fbe" stroke="#aac2dc"/>)}
              {[0,1,2,3].map(i=><circle key={i} cx={127+i*8} cy={86-i*3.4} r="1.8" fill="#327c87"/>)}
            </g>)}
          </svg>
          <div className="relative flex items-center gap-2 text-sm text-muted-foreground"><span className="rounded-xl bg-blue-500/10 p-2 text-blue-600"><Server size={20}/></span>دستگاه‌های تولیدشده</div>
          <div className="relative my-5"><strong className="text-5xl font-bold tabular-nums xl:text-6xl">{persianDigits(data.producedDevices)}</strong>
            <p className="mt-3 text-xs text-muted-foreground">از {persianDigits(data.totalDevices)} دستگاه ثبت‌شده</p></div>
          <div className="relative flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-4 text-sm">
            <span>در حال تولید <b className="ms-2">{persianDigits(data.inProduction)}</b></span>
            <span>در انبار <b className="ms-2">{persianDigits(data.warehouse)}</b></span>
          </div>
        </Link>
        <div className="col-span-2 grid min-w-0 grid-cols-2 gap-3 md:col-span-6 md:gap-4 xl:grid-cols-5">
        {[
          {label:"سفارش‌های تولید",value:data.productionOrderCount,Icon:ClipboardList,span:"xl:col-span-3",tone:"bg-sky-500/10 text-sky-600",href:"/orders"},
          {label:"مشتریان",value:data.customerCount,Icon:Users,span:"xl:col-span-2",tone:"bg-violet-500/10 text-violet-600",href:"/customers"},
          {label:"قطعات تست‌شده",value:data.testedPartCount,Icon:CircuitBoard,span:"xl:col-span-2",tone:"bg-teal-500/10 text-teal-600",href:"/tested-parts"},
          {label:"مراحل منتظر تأیید",value:data.pendingApproval,Icon:Clock3,span:"xl:col-span-3",tone:"bg-amber-500/10 text-amber-600",href:null},
        ].map(({label,value,Icon,tone,href,span}) => {
          const layout = "flex min-w-0 flex-col justify-between gap-3 rounded-3xl border border-border bg-card p-4 xl:p-5 " + span;
          const content = <> 
          <div className="flex items-center justify-between"><span className={"rounded-xl p-2 "+tone}><Icon size={20}/></span>{href && <ArrowUpLeft className="text-muted-foreground group-hover:text-primary" size={16}/>}</div>
          <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="text-xs font-medium text-muted-foreground xl:text-sm">{label}</span><b className="text-2xl tabular-nums">{persianDigits(value)}</b></div>
          </>;
          return href ? <Link key={label} href={href} className={layout+" group transition-shadow hover:shadow-md"}>{content}</Link> : <div key={label} className={layout}>{content}</div>;
        })}
        </div>

        <Card className="col-span-2 min-w-0 rounded-3xl md:col-span-6">
          <CardHeader title="آمار تولید به تفکیک نوع محصول" description="تعداد دستگاه‌های تولیدشده"/>
          <div className="space-y-5">
            {stats.map(({family, produced}) => (
              <div key={family} className="grid grid-cols-[minmax(65px,90px)_minmax(0,1fr)_auto] items-center gap-3">
                <span dir="ltr" className="truncate text-xs font-semibold">{family}</span>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="meter"
                  aria-label={family+" · تولیدشده"} aria-valuemin={0} aria-valuemax={maxCount} aria-valuenow={produced}>
                  <div className="h-full rounded-full bg-brand" style={{width:(produced/maxCount*100)+"%"}}/>
                </div>
                <span className="min-w-8 text-center text-sm font-semibold tabular-nums">{persianDigits(produced)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="col-span-2 min-w-0 rounded-3xl md:col-span-6">
          <CardHeader title="دستگاه‌ها به تفکیک نوع تولید" description="تعداد و سهم دستگاه‌ها بر اساس هدف ثبت‌شده برای تولید"/>
          {purposeTotal > 0 ? <>
            <div className="mb-3 flex items-baseline justify-between">
              <span className="text-sm font-medium">کل دستگاه‌ها</span>
              <strong className="text-2xl tabular-nums">{persianDigits(purposeTotal)}</strong>
            </div>
            <div aria-hidden="true" className="mb-4 flex h-3 overflow-hidden rounded-full bg-muted">
              {distribution.map(({code, color, share}) => <span key={code} className={color} style={{width: `${share * 100}%`}}/>)}
            </div>
            <table className="w-full text-right text-sm tabular-nums">
              <thead className="text-xs text-muted-foreground"><tr>
                <th scope="col" className="pb-2">نوع تولید</th>
                <th scope="col" className="pb-2 text-end">تعداد</th>
                <th scope="col" className="pb-2 text-end">سهم از کل</th>
              </tr></thead>
              <tbody>{distribution.map(({code, name, color, count, share}) => <tr key={code} className="border-t border-border">
                <th scope="row" className="py-2 font-normal"><span className={`me-2 inline-block size-2 rounded-full ${color}`}/>{name}</th>
                <td className="text-end font-medium">{persianDigits(count)}</td>
                <td className="text-end text-muted-foreground">{shareFormat.format(share)}</td>
              </tr>)}</tbody>
            </table>
          </> : <p className="py-8 text-center text-sm text-muted-foreground">هنوز دستگاهی ثبت نشده است.</p>}
        </Card>
      <Card className="atlas-recent col-span-full min-w-0 overflow-hidden rounded-3xl"><CardHeader title="پنج دستگاه اخیر تولیدشده" description="آخرین دستگاه‌هایی که فرآیند تولید را تکمیل کرده‌اند" action={<Button asChild variant="ghost" className="h-8 px-0 text-primary hover:bg-transparent"><Link href="/units">مشاهده تمام دستگاه‌ها<ArrowUpLeft size={15}/></Link></Button>}/><div className="overflow-x-auto rounded-lg border border-border"><table className="w-full text-right text-sm"><thead><tr>{["شناسه تولید","نوع دستگاه","شناسه دستگاه","مشتری","مدل محصول","تاریخ تکمیل"].map(h=><th scope="col" key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{data.recentDevices?.map(u=><tr key={u.id} className="border-t border-border"><td data-label="شناسه تولید" className="p-3">{u.identifierSequence}</td><td data-label="نوع دستگاه" className="p-3"><Badge tone="brand">{u.family}</Badge></td><td data-label="شناسه دستگاه" className="p-3"><Link className="font-medium text-primary hover:underline" href={`/units/${u.id}`} dir="ltr">{u.identifier}</Link></td><td data-label="مشتری" className="p-3">{u.customer??"بدون مشتری"}</td><td data-label="مدل محصول" className="p-3">{u.model}</td><td data-label="تاریخ تکمیل" className="whitespace-nowrap p-3">{jalaliDate(u.completedAt)}</td></tr>)}</tbody></table>{!data.recentDevices?.length&&<p className="p-5 text-center text-sm text-muted-foreground">هنوز دستگاهی تکمیل نشده است.</p>}</div></Card>
      </div>
    </>}
  </section>;
}
