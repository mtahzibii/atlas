"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "./controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { statusNames } from "./policy";
import { ArrowRight, ChevronDown } from "lucide-react";
import { type LogFile, type Options, type TestedRow } from "./types";
function Files({ files }: { files: LogFile[] }) { return files.length ? <ul className="space-y-3">{files.map(f => <li key={f.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-border p-3 text-sm"><a href={`/api/tested-parts/files/${f.id}`} className="break-all text-primary underline">{f.name}</a><span className="text-xs text-muted-foreground">{persianDigits(Math.ceil(f.size / 1024))} کیلوبایت · {jalaliDate(f.createdAt)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">هنوز فایلی ثبت نشده است.</p>; }
function Section({title,children}:{title:string;children:React.ReactNode}) {
  return <details name="part-info" className="panel group"><summary className="flex cursor-pointer list-none items-center justify-between p-4 text-sm font-bold [&::-webkit-details-marker]:hidden">{title}<ChevronDown size={17} className="transition-transform group-open:rotate-180"/></summary><div className="space-y-3 border-t border-border p-4">{children}</div></details>;
}
export function PartDetail({ id, options, onChanged, onBack }: { onBack?:()=>void; id: string; options: Options; onChanged: () => Promise<void> }) {
  const [part, setPart] = useState<TestedRow | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("status"), [serial, setSerial] = useState(""), [status, setStatus] = useState(""), [reason, setReason] = useState("");
  const loadVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      const p = await requestJson(`/api/tested-parts/${id}`);
      if (version !== loadVersion.current) return;
      setPart(p); setSerial(p.serial); setStatus(p.status); setError("");
    } catch (e) { if (version === loadVersion.current) setError((e as Error).message); }
  }, [id]);
  useEffect(() => { setPart(null); void load(); return () => { loadVersion.current++; }; }, [load]);
  useEffect(() => { setMode(options.canStatus ? "status" : "serial"); }, [options.canStatus]);
  return <div className="space-y-3">{onBack && <div className="flex items-center justify-between gap-2"><h2 className="font-bold">مشخصات قطعه</h2><Button type="button" variant="outline" compact onClick={onBack}><ArrowRight size={16}/>بازگشت به فهرست</Button></div>}{error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-danger">{error}<Button className="mr-3" variant="outline" disabled={busy} onClick={() => void load()}>تازه کردن</Button></p>}{notice && <Toast message={notice}/>}{!part&&!error&&<LoadingState message="در حال دریافت اطلاعات قطعه…"/>}{part && <>
    <section className="panel space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0"><span className="text-xs text-muted-foreground">سریال قطعه</span><h2 dir="ltr" className="break-all text-right font-mono text-lg font-bold">{part.serial}</h2></div>
        <div className="flex flex-wrap gap-2 text-xs font-medium">
          <span className={"rounded-full px-3 py-1.5 "+(part.result==="PASS"?"bg-emerald-500/10 text-success":"bg-red-500/10 text-danger")}>نتیجه تست · {part.result==="PASS"?"قبول":"رد"}</span>
          <span className="rounded-full bg-muted px-3 py-1.5">{statusNames[part.status]}</span>
        </div>
      </div>
      <dl className="grid gap-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {[["مدل قطعه",part.partModel.name],["پارت‌نامبر",part.partModel.partNumber],["دسته",part.partModel.category.name],
          ["تاریخ تست",jalaliDate(part.testedAt)],["ثبت‌کننده",part.createdBy.displayName],["گروه",part.batch.code]].map(([label,value])=>
          <div className="min-w-0" key={label}><dt className="mb-1 text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium"><bdi>{value}</bdi></dd></div>)}
      </dl>
      {part.notes && <p className="whitespace-pre-wrap break-words text-sm leading-7">{part.notes}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>محل نصب · <bdi>{part.installedUnitLabel ?? "نصب فعال ندارد"}</bdi>{part.installedUnit && <> · شناسه تولید {part.installedUnit.identifierSequence}</>}</span>
    <a className="inline-block text-primary underline" href={`/serials?serial=${encodeURIComponent(part.serial)}`}>تاریخچه نصب و تعویض قطعه</a></div></section>{(options.canManage || options.canStatus) && <Section title="اصلاح با ثبت سابقه"><form onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); setNotice(""); try { await requestJson(`/api/tested-parts/${id}`, "PATCH", { expectedRevision: part.revision, reason, ...(mode === "serial" ? { serial } : { status }) }); await load(); await onChanged(); setReason(""); setNotice("تغییر با دلیل و نام انجام‌دهنده در سابقه ثبت شد."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>
<fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0"><Select label="نوع تغییر" value={mode} onChange={setMode}><option value="status" disabled={!options.canStatus}>تغییر وضعیت</option><option value="serial" disabled={!options.canManage || part.everInstalled}>اصلاح سریال پیش از نصب</option></Select>
      {mode === "serial" ? <Field label="سریال اصلاح‌شده"><Input dir="ltr" required disabled={part.everInstalled} value={serial} onChange={e => setSerial(e.target.value)}/></Field> : <Select label="وضعیت جدید" value={status} onChange={setStatus}><option value={part.status}>{statusNames[part.status]} (فعلی)</option>{["FREE", "DEFECTIVE", "QUARANTINE", ...(part.everInstalled ? ["REMOVED"] : [])].filter(v => v !== part.status && (v !== "FREE" || part.result === "PASS")).map(v => <option key={v} value={v}>{statusNames[v]}</option>)}</Select>}
      <Field label="دلیل تغییر"><Input minLength={3} required value={reason} onChange={e => setReason(e.target.value)}/></Field><Button disabled={busy || (mode === "serial" ? !options.canManage || part.everInstalled : !options.canStatus || part.status === "INSTALLED")} type="submit">ثبت تغییر</Button><p className="text-xs leading-7 text-muted-foreground">نصب و خروج از دستگاه از بخش تولید ثبت می‌شود. سابقه نصب، امکان اصلاح سریال را برای همیشه می‌بندد.</p>
    </fieldset></form></Section>}
    <Section title={"لاگ‌های تست ("+persianDigits((part.batch.files?.length??0)+(part.files?.length??0))+")"}><h3 className="text-sm font-bold">لاگ‌های کل گروه</h3><Files files={part.batch.files ?? []}/><h3 className="border-t border-border pt-3 text-sm font-bold">لاگ‌های اختصاصی قطعه</h3><Files files={part.files ?? []}/></Section>
    <Section title="تاریخچه قطعه"><ol className="space-y-4">{part.events?.map(event => <li key={event.id} className="rounded-xl border border-border p-4 text-sm leading-8"><p className="text-xs text-muted-foreground">{jalaliDate(event.createdAt)} · {event.createdBy.displayName}</p><p>{event.reason}</p>{event.before && <p>قبل: <span dir="ltr">{event.before.serial}</span> · {statusNames[event.before.status]}</p>}<p>بعد: <span dir="ltr">{event.after.serial}</span> · {statusNames[event.after.status]}</p></li>)}</ol></Section>
  </>}</div>;
}
