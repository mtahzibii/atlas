"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { Toast } from "@/components/toast";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { PurposeManager } from "./purpose-manager";
import { identifierDefaults } from "./policy";
import type { ProductionOptions } from "./types";
export function ProductionSettings({ options }: { options: ProductionOptions }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [config, setConfig] = useState(identifierDefaults), [counter, setCounter] = useState({ year: 0, last: 0, issued: 0 }), [next, setNext] = useState(1), [reason, setReason] = useState(""), [gapConfirmed, setGapConfirmed] = useState(false), [ready, setReady] = useState(false);
  async function loadSettings() { if (!options.canConfigure) return; try { const data = await requestJson("/api/production/identifier-settings"); setConfig(data.config); setCounter(data); setNext(data.last + 1); setReady(true); } catch (e) { setError((e as Error).message); } }
  useEffect(() => { void loadSettings(); }, [options.canConfigure]);
  return <div className="space-y-5">{error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-danger">{error}</p>}{notice && <Toast message={notice}/>}
    {options.canCatalog && <PurposeManager initial={options.purposes}/>}
    {!options.canCatalog && !options.canConfigure && <p className="panel p-4 text-sm">برای تغییر تنظیمات شناسه، دسترسی مدیریت تنظیمات لازم است.</p>}
    {options.canConfigure && !ready && !error && <LoadingState message="در حال دریافت تنظیمات تولید…"/>}{options.canConfigure && ready && <div className="panel space-y-5 p-5"><h2 className="text-lg font-bold">الگوی شناسه و شمارنده سالانه</h2><p className="text-sm leading-8">سال {persianDigits(counter.year)}؛ آخرین شماره صادرشده {persianDigits(counter.issued)}؛ مقدار فعلی شمارنده {persianDigits(counter.last)}. تغییر تنظیمات فقط روی شناسه‌های بعدی اثر دارد.</p><fieldset disabled={busy} className="m-0 space-y-4 border-0 p-0"><section className="space-y-3 rounded-xl border border-border p-4">
        <h3 className="font-semibold">سریال دستگاه</h3>
        <div className="grid gap-3 md:grid-cols-[1fr_12rem]">
          <Field label="الگوی سریال"><Input dir="ltr" value={config.serialTemplate} onChange={e=>setConfig(c=>({...c,serialTemplate:e.target.value}))}/></Field>
          <Field label="حداقل تعداد رقم شمارنده"><Input type="number" min={1} max={8} value={config.serialWidth} onChange={e=>setConfig(c=>({...c,serialWidth:Number(e.target.value)}))}/></Field>
        </div>
        <p className="text-xs leading-6">مدل و شمارنده الزامی‌اند. سال و ماه شمسی اختیاری‌اند. <bdi dir="ltr">{"{model} · {year} · {month} · {sequence}"}</bdi></p>
        <p className="text-sm">نمونه برای دستگاه جدید <bdi className="font-mono text-primary" dir="ltr">{config.serialTemplate.replace("{model}","PBA-A080").replace("{year}","1405").replace("{month}","10").replace("{sequence}","598".padStart(Math.min(8,config.serialWidth),"0"))}</bdi></p>
      </section><Field label="الگوی شناسه"><Input dir="ltr" value={config.template} onChange={e => setConfig(c => ({ ...c, template: e.target.value }))}/></Field><p className="text-xs leading-7 text-muted-foreground">بخش‌های الزامی: <span dir="ltr">{"{family} / {model} / {year} / {sequence}"}</span></p><Field label="تعداد رقم شمارنده"><Input type="number" min={5} max={8} value={config.sequenceWidth} onChange={e => setConfig(c => ({ ...c, sequenceWidth: Number(e.target.value) }))}/></Field><div className="grid gap-3 md:grid-cols-3">{Object.entries(config.familyCodes).map(([family, value]) => <Field key={family} label={`کد خانواده ${family}`}><Input dir="ltr" value={value} onChange={e => setConfig(c => ({ ...c, familyCodes: { ...c.familyCodes, [family]: e.target.value.toUpperCase() } }))}/></Field>)}</div><p className="text-xs leading-7 text-muted-foreground">برای نوع محصول جدید، کد خانواده را پیش از صدور شناسه ثبت کنید.</p><Field label="دلیل تغییر تنظیمات یا شمارنده"><Input minLength={3} value={reason} onChange={e => setReason(e.target.value)}/></Field><Button disabled={reason.trim().length < 3} onClick={async () => { setBusy(true); setError(""); try { await requestJson("/api/production/identifier-settings", "POST", { config, reason }); await loadSettings(); setNotice("الگوی شناسه ذخیره شد؛ شناسه‌های قبلی ثابت می‌مانند."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>ذخیره الگوی شناسه</Button>
      <div className="space-y-4 border-t border-border pt-5"><Field label="شماره بعدی پس از ایجاد فاصله"><Input type="number" min={counter.last + 2} value={next} onChange={e => setNext(Number(e.target.value))}/></Field><label className="flex min-h-11 items-center gap-3 text-sm text-warning"><input type="checkbox" checked={gapConfirmed} onChange={e => setGapConfirmed(e.target.checked)}/>ایجاد فاصله در شماره‌ها را تأیید می‌کنم</label><Button variant="outline" disabled={!gapConfirmed || reason.trim().length < 3 || next <= counter.last + 1} onClick={async () => { setBusy(true); setError(""); try { await requestJson("/api/production/identifier-counter", "POST", { expectedLastValue: counter.last, nextValue: next, reason, confirmGap: gapConfirmed }); await loadSettings(); setGapConfirmed(false); setReason(""); setNotice("شمارنده جلو برده شد و دلیل آن در تاریخچه ثبت شد."); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>ثبت فاصله شمارنده</Button></div></fieldset></div>}
  </div>;
}
