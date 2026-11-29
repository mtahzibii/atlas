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
import { sendLog, type LogFile, type Options, type TestedRow } from "./types";
function Files({ files }: { files: LogFile[] }) { return files.length ? <ul className="space-y-3">{files.map(f => <li key={f.id} className="flex flex-wrap justify-between gap-2 rounded-xl border border-border p-3 text-sm"><a href={`/api/tested-parts/files/${f.id}`} className="break-all text-primary underline">{f.name}</a><span className="text-xs text-muted-foreground">{persianDigits(Math.ceil(f.size / 1024))} کیلوبایت · {jalaliDate(f.createdAt)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">هنوز فایلی ثبت نشده است.</p>; }
export function PartDetail({ id, options, onChanged }: { id: string; options: Options; onChanged: () => Promise<void> }) {
  const [part, setPart] = useState<TestedRow | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("status"), [serial, setSerial] = useState(""), [status, setStatus] = useState(""), [reason, setReason] = useState(""), [target, setTarget] = useState("parts"), [files, setFiles] = useState<File[]>([]), [fileKey, setFileKey] = useState(0);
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
  return <div className="space-y-5">{error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-danger">{error}<Button className="mr-3" variant="outline" disabled={busy} onClick={() => void load()}>تازه کردن</Button></p>}{notice && <Toast message={notice}/>}{!part&&!error&&<LoadingState message="در حال دریافت اطلاعات قطعه…"/>}{part && <>
    <div className="panel p-5"><h2 dir="ltr" className="break-all text-right text-2xl font-bold">{part.serial}</h2><div className="mt-4 grid gap-3 text-sm md:grid-cols-2"><p>مدل: <b dir="ltr">{part.partModel.partNumber} — {part.partModel.name}</b></p><p>دسته: {part.partModel.category.name}</p><p>تاریخ تست: {jalaliDate(part.testedAt)}</p><p>ثبت‌کننده: {part.createdBy.displayName}</p><p>نتیجه: {part.result === "PASS" ? "قبول" : "رد"}</p><p>وضعیت: {statusNames[part.status]}</p><p>گروه: <span dir="ltr">{part.batch.code}</span></p><p>محل نصب: {part.installedUnitLabel ?? "نصب فعال ندارد"}</p></div>{part.notes && <p className="mt-4 text-sm leading-8">{part.notes}</p>}</div>
    <a className="inline-block text-primary underline" href={`/serials?serial=${encodeURIComponent(part.serial)}`}>تاریخچه نصب و تعویض قطعه</a>{(options.canManage || options.canStatus) && <form className="panel space-y-4 p-5" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); setNotice(""); try { await requestJson(`/api/tested-parts/${id}`, "PATCH", { expectedRevision: part.revision, reason, ...(mode === "serial" ? { serial } : { status }) }); await load(); await onChanged(); setReason(""); setNotice("تغییر با دلیل و نام انجام‌دهنده در سابقه ثبت شد."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>
<fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0">      <h3 className="font-bold">اصلاح با ثبت سابقه</h3><Select label="نوع تغییر" value={mode} onChange={setMode}><option value="status" disabled={!options.canStatus}>تغییر وضعیت</option><option value="serial" disabled={!options.canManage || part.everInstalled}>اصلاح سریال پیش از نصب</option></Select>
      {mode === "serial" ? <Field label="سریال اصلاح‌شده"><Input dir="ltr" required disabled={part.everInstalled} value={serial} onChange={e => setSerial(e.target.value)}/></Field> : <Select label="وضعیت جدید" value={status} onChange={setStatus}><option value={part.status}>{statusNames[part.status]} (فعلی)</option>{["FREE", "DEFECTIVE", "QUARANTINE", ...(part.everInstalled ? ["REMOVED"] : [])].filter(v => v !== part.status && (v !== "FREE" || part.result === "PASS")).map(v => <option key={v} value={v}>{statusNames[v]}</option>)}</Select>}
      <Field label="دلیل تغییر"><Input minLength={3} required value={reason} onChange={e => setReason(e.target.value)}/></Field><Button disabled={busy || (mode === "serial" ? !options.canManage || part.everInstalled : !options.canStatus || part.status === "INSTALLED")} type="submit">ثبت تغییر</Button><p className="text-xs leading-7 text-muted-foreground">نصب و خروج از دستگاه از بخش تولید ثبت می‌شود. سابقه نصب، امکان اصلاح سریال را برای همیشه می‌بندد.</p>
    </fieldset></form>}
    <div className="panel space-y-4 p-5"><h3 className="font-bold">لاگ‌های کل گروه</h3><Files files={part.batch.files ?? []}/><h3 className="border-t border-border pt-5 font-bold">لاگ‌های اختصاصی قطعه</h3><Files files={part.files ?? []}/>{options.canManage && <form className="space-y-4 border-t border-border pt-5" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { for (const file of files) await sendLog(file, target as "batches" | "parts", target === "batches" ? part.batch.id : id); setFiles([]); setFileKey(k => k + 1); await load(); setNotice("فایل‌ها بارگذاری شدند؛ فایل‌های قبلی محفوظ هستند."); } catch (e) { await load(); setError((e as Error).message); } finally { setBusy(false); } }}><fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0"><Select label="محدوده فایل‌های جدید" value={target} onChange={setTarget}><option value="parts">فقط همین قطعه</option><option value="batches">تمام قطعات این گروه</option></Select><Field label="انتخاب لاگ‌ها"><input key={fileKey} type="file" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))}/></Field><Button disabled={busy || !files.length} type="submit">بارگذاری فایل‌ها</Button></fieldset></form>}</div>
    <div className="panel p-5"><h3 className="mb-4 font-bold">تاریخچه قطعه</h3><ol className="space-y-4">{part.events?.map(event => <li key={event.id} className="rounded-xl border border-border p-4 text-sm leading-8"><p className="text-xs text-muted-foreground">{jalaliDate(event.createdAt)} · {event.createdBy.displayName}</p><p>{event.reason}</p>{event.before && <p>قبل: <span dir="ltr">{event.before.serial}</span> · {statusNames[event.before.status]}</p>}<p>بعد: <span dir="ltr">{event.after.serial}</span> · {statusNames[event.after.status]}</p></li>)}</ol></div>
  </>}</div>;
}
