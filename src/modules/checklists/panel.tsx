"use client";
import { excelFont } from "@/lib/report-header";
import { askDecision } from "@/components/decision-dialog";
import { LoadingState } from "@/components/ui/loading-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Printer, FileText, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { jalaliDate, persianDigits } from "@/lib/date";
import { applicability, assertAnswers, sectionsSchema, type Answer } from "./policy";
import { checklistFilename, documentStatus, resolvedReference } from "./view";
import { ChecklistHelp } from "./help";
import type { Context } from "./core";
import type { stepChecklist } from "./service";
import type { JsonDates } from "@/modules/assembly/types";
type Data = JsonDates<Awaited<ReturnType<typeof stepChecklist>>>;
export function ChecklistPanel({ stepId, attempt, stepRevision, unitRevision, editable: allowed = true, onDirtyChange, onReadyChange, busy = false, mutate, readonly = false, history=false }: { history?:boolean; stepId: string; attempt: number; stepRevision?: number; unitRevision?: number; editable?: boolean; onDirtyChange?: (dirty: boolean) => void; onReadyChange?: (ready: boolean) => void; busy?: boolean; readonly?: boolean; mutate?: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [data, setData] = useState<Data | null>(null), [answers, setAnswers] = useState<Answer[]>([]), [selected, setSelected] = useState(0), [error, setError] = useState(""), [noteOpen, setNoteOpen] = useState<Record<string, boolean>>({}); const generation = useRef(0);
  const [saving, setSaving] = useState(false);
  const [lastSave, setLastSave] = useState<{ id: string; time: Date } | null>(null);
  const [checkedSave, setCheckedSave] = useState("");
  const loaded = useRef("");
  const load = useCallback(async () => { const v = ++generation.current; const value: Data = await requestJson(`/api/checklists/steps/${stepId}`); if (v === generation.current) { setData(value); const instance = value.binding?.instances.find(i => i.attempt === attempt), key = instance ? `${instance.id}:${instance.revision}` : ""; if (loaded.current !== key) { if (loaded.current.split(":")[0] !== key.split(":")[0]) setNoteOpen({}); loaded.current = key; setAnswers(instance?.answers as unknown as Answer[] ?? []); } } }, [stepId, attempt]);
  useEffect(() => { let active = true; void load().catch(e => { if (active) setError((e as Error).message); }); return () => { active = false; generation.current++; }; }, [load, stepRevision, unitRevision]);
  const binding = data?.binding, instance = binding?.instances.find(i => i.attempt === (selected || attempt)), sections = binding ? sectionsSchema.parse(binding.template.sections) : [], context = instance?.context as unknown as Context | undefined;
  const editable = !!instance && allowed && !readonly && !selected && data?.canEdit && !instance.submittedAt && !!mutate;
  const syncing = busy || saving || (stepRevision !== undefined && data?.stepRevision !== stepRevision) || (unitRevision !== undefined && data?.unitRevision !== unitRevision);
  const dirty = !!editable && JSON.stringify(answers) !== JSON.stringify(instance?.answers ?? []);
  useEffect(() => { onDirtyChange?.(dirty); return () => onDirtyChange?.(false); }, [dirty, onDirtyChange]);
  const displayed = editable ? answers : instance?.answers as unknown as Answer[] ?? [];
  const reviewItems = context ? sections.flatMap(section => section.items).filter(item => item.kind !== "NOTE" && applicability(item, context.facts) !== "NA") : [];
  const reviewedCount = reviewItems.filter(item => displayed.some(answer => answer.itemId === item.id && (answer.state === "DONE" || answer.state === "NA"))).length;
  const notesNeeded = reviewItems.filter(item => displayed.some(answer => answer.itemId === item.id && answer.state === "NA" && !answer.note?.trim())).length;
  const missing = new Set<string>();
  if (editable && context && checkedSave === instance?.id) {
    const reviewed = new Set(displayed.filter(a => a.state === "DONE" || a.state === "NA").map(a => a.itemId));
    for (const section of sections) for (const item of section.items) {
      if (item.kind !== "NOTE" && applicability(item, context.facts) !== "NA" && !reviewed.has(item.id)) missing.add(item.id);
    }
  }
  let ready = !!binding && !!instance && !!context && !selected && !dirty && !error && (stepRevision === undefined || data?.stepRevision === stepRevision) && (unitRevision === undefined || data?.unitRevision === unitRevision);
  if (ready && context) { try { assertAnswers(sections, context.facts, displayed, true); } catch { ready = false; } }
  useEffect(() => { onReadyChange?.(ready); return () => onReadyChange?.(false); }, [ready, onReadyChange]);
  const exportTitle = binding ? binding.template.title + " · نسخه " + persianDigits(binding.template.version) : "چک‌لیست";
  const exportFields = context ? [["مشتری", context.header.customerName], ["شناسه تولید", String(context.header.identifierSequence ?? "—")], ["شناسه دستگاه", context.header.identifier], ["مدل", context.header.partNumber], ["تاریخ شروع تولید", context.header.productionStartedAt ? jalaliDate(context.header.productionStartedAt) : "ثبت نشده"], ["IPMI", context.header.ipmiIp || "ثبت نشده"], ["IP داخلی", context.header.internalIp || "ثبت نشده"]] : [];
  function printDraft() {
    const win = window.open("", "_blank");
    if (!win) { setError("پنجره چاپ باز نشد."); return; }
    const doc = win.document; doc.documentElement.lang = "fa"; doc.documentElement.dir = "rtl";
    doc.title = binding?.template.title || exportTitle;
    const style = doc.createElement("style"); style.textContent = "body{font-family:Vazir,Vazirmatn,Arial,sans-serif;font-size:12px;padding:16px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:8px;text-align:right}tr{break-inside:avoid}"; doc.head.append(style);
    const heading = doc.createElement("h1"); heading.textContent = doc.title + " — پیش‌نویس"; doc.body.append(heading);
    const meta = doc.createElement("div");
    meta.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:12px";
    for (const [label, value] of exportFields) {
      const field = doc.createElement("div");
      field.textContent = label + ": " + value;
      meta.append(field);
    }
    doc.body.append(meta);
    const table = doc.createElement("table"); const head = table.insertRow(); for (const label of ["بخش","شرح","نتیجه","مقدار","یادداشت"]) { const th=doc.createElement("th"); th.textContent=label; head.append(th); }
    for (const section of sections) for (const item of section.items) { const a=displayed.find(v=>v.itemId===item.id); const row=table.insertRow(); for(const value of [section.title,item.text,a?.state==="DONE"?"انجام شد":a?.state==="FAILED"?"مردود":a?.state==="NA"?"عدم نیاز":"شروع نشده",a?.value??"",a?.note??""]) row.insertCell().textContent=value; }
    doc.body.append(table); win.focus(); win.print();
  }
  async function exportExcel() {
    if (!binding) return;
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    const sheet = book.addWorksheet("چک‌لیست", { views: [{ rightToLeft: true }] });
    [24, 55, 17, 25, 34].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
    sheet.mergeCells("A1:E1");
    sheet.getCell("A1").value = exportTitle;
    const headers = new Set([1]);
    for (const [label, value] of exportFields) {
      const row = sheet.addRow([label, value]);
      sheet.mergeCells(row.number, 2, row.number, 5);
    }
    const header = sheet.addRow(["بخش", "شرح بررسی", "نتیجه", "مقدار", "یادداشت"]);
    headers.add(header.number);
    for (const section of sections) {
      for (const item of section.items) {
        const answer = displayed.find(a => a.itemId === item.id);
        const state = item.kind === "NOTE" ? "راهنما" : answer?.state === "DONE" ? "انجام شد" : answer?.state === "FAILED" ? "مردود" : answer?.state === "NA" ? "عدم نیاز" : "شروع نشده";
        sheet.addRow([section.title, item.text, state, answer?.value ?? "", answer?.note ?? ""]);
      }
    }
    sheet.eachRow((row, index) => {
      const heading = headers.has(index);
      row.eachCell({includeEmpty: true}, cell => {
        cell.font = { ...excelFont, bold: heading, color: {argb: heading ? "FFFFFFFF" : "FF203647"} };
        cell.fill = {type: "pattern", pattern: "solid", fgColor: {argb: heading ? "FF245B61" : index % 2 ? "FFF0F6F5" : "FFFFFFFF"}};
        cell.alignment = {horizontal: index === 1 ? "center" : "right", vertical: "middle", readingOrder: "rtl", wrapText: true};
        cell.border = {bottom: {style: "thin", color: {argb: "FFD0DDDB"}}};
      });
      if (heading) row.height = index === 1 ? 34 : 24;
    });
    sheet.pageSetup = {orientation:"landscape", paperSize:9, fitToPage:true, fitToWidth:1, fitToHeight:0};
    const buffer = await book.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = checklistFilename(binding.template.title, "xlsx");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const change = (id: string, value: Partial<Answer>) => setAnswers(current => current.map(a => a.itemId === id ? { ...a, ...value } : a));
  async function save(action: string) { if (!instance || !data || !mutate) return; setSaving(true); if (action === "SAVE") setCheckedSave(instance.id); setError(""); try { await mutate(() => requestJson(`/api/checklists/instances/${instance.id}`, "POST", { action, expectedRevision: instance.revision, expectedStepRevision: stepRevision ?? data.stepRevision, expectedUnitRevision: unitRevision ?? data.unitRevision, reason: action === "REFRESH" ? "بازخوانی فرم پس از تغییر اطلاعات دستگاه" : "ثبت پاسخ‌های چک‌لیست", answers })); if (action === "SAVE") setLastSave({ id: instance.id, time: new Date() }); await load(); if (action === "REFRESH") setNoteOpen({}); } catch (e) { setError((e as Error).message); } finally { setSaving(false); } }
  return <section className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-3 sm:p-5" aria-label="چک‌لیست الکترونیکی">{error && <p role="alert" className="text-sm text-danger">{error}<Button type="button" variant="outline" className="mr-2" disabled={busy} onClick={() => void load().then(() => setError("")).catch(e => setError((e as Error).message))}>بازخوانی فرم</Button></p>}{!data ? <LoadingState message="دریافت چک‌لیست…"/> : !binding ? <p className="text-sm">برای این مرحله چک‌لیست متصل نشده است.</p> : <>{binding.template.isSample && <p role="note" className="text-sm text-warning">این قالب نمونه است و فرم مرجع رسمی شرکت نیست.</p>}{history && binding.instances.length > 1 && <Select label="سوابق تلاش‌های چک‌لیست" value={String(selected)} onChange={v => setSelected(Number(v))}><option value="0">تلاش جاری</option>{binding.instances.filter(i => i.attempt !== attempt).map(i => <option key={i.id} value={i.attempt}>تلاش {persianDigits(i.attempt)}</option>)}</Select>}
    {!instance || !context ? <p className="text-sm leading-8">فرم با شروع مرحله ایجاد می‌شود؛ نسخه قالب این دستگاه محفوظ است.</p> : <>
      <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-lg bg-muted/40 px-3 py-2 text-xs" aria-live="polite"><span>{persianDigits(reviewedCount)} بررسی‌شده</span><span>{persianDigits(reviewItems.length - reviewedCount)} باقی‌مانده</span>{notesNeeded > 0 && <span className="text-danger">{persianDigits(notesNeeded)} نیازمند توضیح</span>}</div>
      <fieldset disabled={syncing || !editable} className="m-0 min-w-0 space-y-4 border-0 p-0">{[...sections].sort((a,b)=>Number(a.items.every(i=>i.kind==="NOTE"))-Number(b.items.every(i=>i.kind==="NOTE"))).map(section => <fieldset key={section.id} className="min-w-0 rounded-xl border border-border bg-card"><legend className="sr-only">{section.title}</legend><h5 className="border-b border-border border-s-[3px] border-s-brand bg-muted/50 px-4 py-2.5 text-sm font-semibold text-foreground">{section.title}</h5><div className="px-3">{[...section.items].sort((a,b)=>Number(a.kind==="NOTE")-Number(b.kind==="NOTE")).map(item => { const a = displayed.find(a => a.itemId === item.id), applies = applicability(item, context.facts), reference = resolvedReference(item, context); if (applies === "NA") return null; const reviewed = a?.state === "DONE" || a?.state === "NA"; const showNote = !editable ? !!a?.note : noteOpen[item.id] ?? (a?.state==="NA" || !!a?.note); return <div key={item.id} className="grid items-center gap-3 border-b border-border py-3 last:border-b-0 lg:grid-cols-[minmax(0,1fr)_auto]"><div className="flex items-center gap-2">{item.kind !== "NOTE" && <span aria-label={reviewed ? "بررسی شده" : "بررسی نشده"} className={`grid size-5 shrink-0 place-items-center rounded border ${reviewed ? "border-primary bg-primary text-white" : "border-border bg-muted"}`}>{reviewed && <Check size={14}/>}</span>}<p className="text-sm leading-7">{item.text}{item.expectedVersion && <span className="ms-2 rounded-md bg-muted px-2 py-1 text-xs">نسخه مورد انتظار <bdi>{item.expectedVersion}</bdi></span>}{missing.has(item.id) && <span className="ms-2 text-xs text-danger">بررسی نشده</span>}</p>{(item.help || (reference && !item.expectedVersion)) && <ChecklistHelp label={item.text} text={[item.help, !item.expectedVersion && reference && `مرجع: ${reference}`].filter(Boolean).join("\n")}/>}{applies === "UNKNOWN" && <p className="text-xs text-warning">اطلاعات شرط کاربرد کامل نیست؛ بررسی کارشناس لازم است.</p>}</div>{item.kind !== "NOTE" && <div className="flex flex-wrap items-center justify-end gap-2.5">{item.kind === "VALUE" && (a?.state === "DONE" || (!editable && a?.value)) && <label className="flex items-center gap-2 text-xs">{item.valueLabel || "مقدار بررسی‌شده"}<Input aria-label={item.valueLabel || `مقدار ${item.text}`} placeholder={item.valueLabel || "مقدار"} dir="auto" inputMode={item.valueType==="NUMBER"?"decimal":"text"} maxLength={2000} className="h-8 min-h-8 w-32 text-xs" value={a?.value ?? ""} onChange={e => change(item.id, { value: e.target.value })}/></label>}<label className="flex min-h-8 shrink-0 items-center gap-1.5 text-xs"><input type="checkbox" aria-label={`تکمیل ${item.text}`} checked={a?.state === "DONE"} onChange={e => { if (a?.state === "NA") setNoteOpen(v => ({ ...v, [item.id]: false })); change(item.id, { state: e.target.checked ? "DONE" : "PENDING" }); }}/>انجام شد</label><label className="flex min-h-8 shrink-0 items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" aria-label={`عدم نیاز ${item.text}`} checked={a?.state === "NA"} onChange={e => { change(item.id, { state: e.target.checked ? "NA" : "PENDING" }); const open = e.target.checked; setNoteOpen(v => ({ ...v, [item.id]: open })); }}/>عدم نیاز</label><button type="button" role="switch" aria-label={`نیاز به ارایه توضیحات دارد؟ ${item.text}`} aria-checked={showNote} onClick={() => setNoteOpen(v => ({...v, [item.id]: !showNote}))} className="flex min-h-8 min-w-0 items-center gap-2 rounded text-xs focus-visible:outline-2 focus-visible:outline-primary"><span className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${showNote ? "bg-primary" : "bg-slate-300"}`}><span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${showNote ? "right-[18px]" : "right-0.5"}`}/></span><span>نیاز به ارایه توضیحات دارد؟</span></button></div>}{item.kind !== "NOTE" && showNote && <div className="lg:col-span-2"><textarea className="min-h-16 w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-sm focus:border-primary/60 focus:ring-1 focus:ring-primary/10" rows={3} maxLength={3000} aria-label={`یادداشت ${item.text}`} placeholder="توضیحات" value={a?.note ?? ""} onChange={e => change(item.id, { note: e.target.value })}/></div>}</div>; })}</div></fieldset>)}</fieldset>
      {missing.size > 0 && <p role="status" className="text-xs text-danger">{persianDigits(missing.size)} مورد هنوز بررسی نشده است.</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        {editable && <Button type="button" disabled={syncing} onClick={() => void save("SAVE")}>ذخیره چک‌لیست</Button>}{editable && <span className="text-xs text-muted-foreground" aria-live="polite">{dirty ? "تغییرات ذخیره نشده" : lastSave?.id === instance.id ? "آخرین ذخیره ساعت " + new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(lastSave.time) : "تکمیل مرحله جداگانه ثبت می‌شود."}</span>}
        <div className="mr-auto flex flex-wrap items-center gap-2">
          {instance.documents[0] ? <><Button asChild variant="outline"><a target="_blank" rel="noreferrer" href={`/api/checklists/documents/${instance.documents[0].id}/print`} aria-label="چاپ" title="پرینت چک لیست"><Printer size={18}/></a></Button><Button compact asChild variant="pdf"><a href={`/api/checklists/documents/${instance.documents[0].id}/pdf`} aria-label="خروجی PDF" title="خروجی PDF چک لیست"><FileText size={18}/></a></Button></> : <><Button type="button" variant="outline" aria-label="چاپ پیش‌نویس" title="پرینت چک لیست" onClick={printDraft}><Printer size={18}/></Button><Button compact type="button" variant="outline" aria-label="ذخیره PDF پیش‌نویس از پنجره چاپ" title="خروجی PDF چک لیست" onClick={printDraft}><FileText size={18}/></Button></>}
          <Button compact type="button" variant="export" aria-label="خروجی Excel چک‌لیست" onClick={()=>void exportExcel().catch(e=>setError(String(e)))}><FileSpreadsheet size={18}/></Button>
        </div>
      </div>
      {editable && error.includes("بازخوانی فرم لازم است") && <div className="rounded-lg bg-muted p-3"><p className="mb-2 text-xs text-warning">بازخوانی، پاسخ‌های جاری را از نو ایجاد می‌کند.</p><Button type="button" variant="outline" disabled={busy} onClick={async()=>{if(await askDecision("پاسخ‌های جاری بازنشانی شوند؟"))void save("REFRESH");}}>اصلاح فرم با اطلاعات جدید</Button></div>}
      <div className="space-y-2">{instance.documents.map((d,index) => <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-3 text-sm"><span>سند {persianDigits(d.version)} · {documentStatus(d.content)}</span>{index > 0 && <><Button asChild variant="outline"><a target="_blank" rel="noreferrer" href={`/api/checklists/documents/${d.id}/print`} aria-label={`چاپ سند ${persianDigits(d.version)}`}><Printer size={18}/></a></Button><Button compact asChild variant="pdf"><a href={`/api/checklists/documents/${d.id}/pdf`} aria-label={`خروجی PDF سند ${persianDigits(d.version)}`}><FileText size={18}/></a></Button></>}</div>)}{!instance.documents.length && <p className="text-xs text-muted-foreground">سند رسمی پس از تکمیل مرحله ایجاد می‌شود؛ پیش‌نویس را می‌توان چاپ یا در پنجره چاپ به PDF تبدیل کرد.</p>}</div>
    </>}
  </>}
  </section>;
}
