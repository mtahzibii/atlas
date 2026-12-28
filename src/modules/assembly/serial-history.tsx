"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/design";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate } from "@/lib/date";
import { statusNames } from "@/modules/tested-parts/policy";
import { dispositionNames, dispositions } from "./policy";
import type { HistoryData } from "./types";
const eventNames: Record<string, string> = { INSTALLED: "نصب قطعه", REPLACEMENT_INSTALLED: "نصب قطعه جایگزین", REMOVED: "خروج از دستگاه", DISPOSITION: "تعیین وضعیت قطعه", TEST_REGISTERED: "ثبت نتیجه تست" };
export function SerialHistory({ initialSerial = "" }: { initialSerial?: string }) {
  const [serial, setSerial] = useState(initialSerial), [query, setQuery] = useState(initialSerial), [part, setPart] = useState<HistoryData | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [status, setStatus] = useState("FREE"), [reason, setReason] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => { if (!query.trim()) return; const v = ++generation.current; setBusy(true); setError(""); setPart(null); try { const value = await requestJson(`/api/assembly/history?serial=${encodeURIComponent(query)}`); if (v === generation.current) { setPart(value); setReason(""); } } catch (e) { if (v === generation.current) setError((e as Error).message); } finally { if (v === generation.current) setBusy(false); } }, [query]);
  useEffect(() => { void load(); return () => { generation.current++; }; }, [load]);
  const test = part?.testedPart;
  const active = part?.installations.find(i => !i.removedAt);
  type Installation = HistoryData["installations"][number];
  const history: {id:string; date:string; actor?:string; title:string; detail:string; install?:Installation}[] = [];
  if (part) {
    const matched = new Set<string>();
    for (const install of part.installations) {
      for (const removed of [false, true]) {
        const date = removed ? install.removedAt : install.installedAt;
        if (!date) continue;
        const event = part.events.find(e => {
          const payload = (removed ? e.before : e.after) as {componentId?:string} | null;
          return payload?.componentId === install.id && (removed ? e.action === "REMOVED" : ["INSTALLED","REPLACEMENT_INSTALLED"].includes(e.action));
        });
        if (event) matched.add(event.id);
        const detail = removed ? [install.removalDisposition && dispositionNames[install.removalDisposition], install.replacedBy && ("قطعه جایگزین: " + (install.replacedBy.physicalPart?.serial ?? "بدون سریال"))] :
          [install.testVerified ? "تست تأییدشده هنگام نصب" : "بدون سابقه تست تأییدشده"];
        history.push({id: install.id + (removed ? "-out" : "-in"), date, install,
          actor: (removed ? install.removedBy : install.installedBy)?.displayName,
          title: eventNames[event?.action ?? (removed ? "REMOVED" : "INSTALLED")],
          detail: [event?.reason || (removed && install.removalReason), ...detail].filter(Boolean).join(" · ")});
      }
    }
    for (const event of part.events) {
      if (!matched.has(event.id)) history.push({id:event.id, date:event.createdAt, actor:event.createdBy.displayName,
        title:eventNames[event.action] ?? event.action, detail:event.reason ?? ""});
    }
    history.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
  }
  return <section className="min-w-0 space-y-5"><header><h1 className="text-2xl font-bold">ردیابی سریال قطعات</h1><p className="mt-3 text-sm leading-8 text-muted-foreground">در این بخش می‌توانید سوابق هر قطعه را ردیابی کنید.</p></header>
    <form className="panel grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-4" onSubmit={e => {
      e.preventDefault();
      const value = serial.normalize("NFKC").trim();
      if (query === value) void load();
      else setQuery(value);
    }}>
      <Input type="search" aria-label="سریال قطعه" placeholder="سریال یا پارت نامبر قطعه موردنظر را وارد کنید" dir={serial ? "auto" : "rtl"} required autoComplete="off" className="w-full min-w-0 placeholder:text-right placeholder:text-xs placeholder:text-muted-foreground/75" value={serial} onChange={e => setSerial(e.target.value)}/>
      <Button className="min-w-24 sm:min-w-28" disabled={busy || !serial.trim()} type="submit"><Search size={16}/>جستجو</Button>
    </form>
    {busy && <LoadingState message="در حال دریافت تاریخچه…"/>}{error && <p role="alert" className="panel p-5 text-danger">{error}</p>}
    {part && <>
      <section className="panel space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3"><h2 className="font-bold">مشخصات قطعه</h2><Badge>{part.status === "FREE" ? "آزاد" : statusNames[part.status]}</Badge><span className="text-xs text-muted-foreground">{active ? <>نصب‌شده روی <a className="text-primary underline" href={"/units/" + active.unit.id}><bdi>{active.unit.identifier}</bdi> · شناسه تولید {active.unit.identifierSequence}</a></> : "نصب فعال ندارد"}</span></div>
        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <div className="min-w-0 rounded-lg bg-muted/50 px-4 py-3"><dt className="text-xs text-muted-foreground">سریال</dt><dd className="mt-1 break-all font-mono font-semibold"><bdi>{part.serial}</bdi></dd></div>
          <div className="min-w-0 rounded-lg bg-muted/50 px-4 py-3"><dt className="text-xs text-muted-foreground">دسته قطعه</dt><dd className="mt-1">{part.partModel.category.name}</dd></div>
          <div className="min-w-0 rounded-lg bg-muted/50 px-4 py-3"><dt className="text-xs text-muted-foreground">پارت‌نامبر</dt><dd className="mt-1 break-all font-mono font-semibold"><bdi>{part.partModel.partNumber}</bdi></dd></div>
          <div className="min-w-0 rounded-lg bg-muted/50 px-4 py-3"><dt className="text-xs text-muted-foreground">نام مدل</dt><dd className="mt-1 break-words font-medium"><bdi>{part.partModel.name}</bdi></dd></div>
        </dl>
      </section>
      <section className="panel space-y-2 p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <h3 className="font-bold">تست و فایل‌های لاگ</h3>
          {test ? <>
            <Badge tone={test.result === "PASS" ? "success" : "danger"}>{test.result === "PASS" ? "قبول" : "رد"}</Badge>
            <span className="text-xs text-muted-foreground">{jalaliDate(test.testedAt)}</span>
            <Button asChild variant="outline" className="sm:ms-auto">
              <a href={`/tested-parts?part=${test.id}`}>مشاهده جزئیات تست</a>
            </Button>
          </> : <span className="text-sm text-muted-foreground">سابقه تست ثبت نشده است.</span>}
        </div>
      </section>
      <section className="panel space-y-2 p-4">
        <h3 className="font-bold">سوابق نصب و رویدادهای قطعه</h3>
        {history.length ? <ol className="divide-y divide-border">{history.map(row => <li key={row.id} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm leading-6">
          <strong>{row.title}</strong><time dateTime={row.date}>{jalaliDate(row.date)}</time>
          {row.actor && <span>توسط {row.actor}</span>}
          {row.install && <><a href={"/units/" + row.install.unit.id} className="text-primary underline"><bdi>{row.install.unit.identifier}</bdi> · شناسه تولید {row.install.unit.identifierSequence}</a><span>{row.install.unit.customer?.name ?? "بدون مشتری"}</span></>}
          <span className="text-muted-foreground">{row.detail}</span>
        </li>)}</ol> : <p className="text-sm text-muted-foreground">هنوز سابقه‌ای برای این قطعه ثبت نشده است.</p>}
      </section>
      {part.canDisposition && !active && <form className="panel p-5" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(""); try { await requestJson(`/api/assembly/disposition/${part.id}`, "POST", { status, reason }); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}><fieldset disabled={busy} className="m-0 space-y-4 border-0 p-0"><h3 className="font-bold">تعیین وضعیت قطعه خارج‌شده</h3><Select label="وضعیت قطعه" value={status} onChange={setStatus}>{dispositions.map(s => <option key={s} value={s}>{dispositionNames[s]}</option>)}</Select><Field label="دلیل تعیین وضعیت"><textarea rows={3} required minLength={3} value={reason} onChange={e => setReason(e.target.value)} className="rounded-xl border border-border bg-card p-3"/></Field><Button type="submit">ثبت وضعیت قطعه</Button></fieldset></form>}
    </>}
  </section>;
}
