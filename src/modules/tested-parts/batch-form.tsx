"use client";
import { DatePicker } from "@/components/date-picker";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { Field, Select } from "./controls";
import { currentJalaliDate, normalizeSerial } from "./policy";
import { sendLog, type Options, type SerialMatch } from "./types";

export function BatchForm({ options, onSaved, onCancel }: { options: Options; onSaved: (batch: { id: string; code: string; parts: { id: string; serial: string }[]; attachmentError?: string }) => void; onCancel: () => void }) {
  const [categoryId, setCategoryId] = useState(""), [modelId, setModelId] = useState(""), [categorySearch, setCategorySearch] = useState(""), [modelSearch, setModelSearch] = useState("");
  const [count, setCount] = useState(1), [testedAt, setTestedAt] = useState(currentJalaliDate), [notes, setNotes] = useState(""), [rows, setRows] = useState([{ serial: "", result: "PASS", notes: "" }]);
  const [matches, setMatches] = useState<SerialMatch[]>([]), [files, setFiles] = useState<File[]>([]), [rowFiles, setRowFiles] = useState<Record<number, File[]>>({});
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [checking, setChecking] = useState(false), [checkFailed, setCheckFailed] = useState(false);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const serialKey = JSON.stringify(rows.map(r => r.serial));
  useEffect(() => {
    let cancelled = false; setChecking(true); setCheckFailed(false); setMatches([]);
    const timer = setTimeout(() => { void requestJson("/api/tested-parts/serials/check", "POST", { serials: JSON.parse(serialKey) }).then(r => { if (!cancelled) setMatches(r.matches); }).catch(() => { if (!cancelled) setCheckFailed(true); }).finally(() => { if (!cancelled) setChecking(false); }); }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [serialKey]);
  const models = options.models.filter(p => p.active && p.categoryId === categoryId && `${p.name} ${p.partNumber}`.toLowerCase().includes(modelSearch.toLowerCase()));
  function resize(value: number) { if (!Number.isInteger(value) || value < 1 || value > 500) return; setCount(value); setRows(current => Array.from({ length: value }, (_, i) => current[i] ?? { serial: "", result: "PASS", notes: "" })); setRowFiles(current => Object.fromEntries(Object.entries(current).filter(([i]) => Number(i) < value))); }
  return <form className="panel space-y-5 p-5" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const batch = await requestJson("/api/tested-parts/batches", "POST", { partModelId: modelId, testedAt, notes, parts: rows });
      // Records are already committed. Preserve their IDs even if an attachment needs a retry.
      try { for (const file of files) await sendLog(file, "batches", batch.id); for (const [index, selected] of Object.entries(rowFiles)) for (const file of selected) { const serial = normalizeSerial(rows[Number(index)].serial); const part = batch.parts.find((p: { serial: string }) => p.serial === serial); await sendLog(file, "parts", part.id); } }
      catch (e) { onSaved({ ...batch, attachmentError: (e as Error).message }); return; }
      onSaved(batch);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}>
    <h2 className="text-xl font-bold">ثبت گروه جدید قطعات تست‌شده</h2>
    <div className="grid gap-4 md:grid-cols-2"><Field label="جستجوی دسته"><Input value={categorySearch} onChange={e => setCategorySearch(e.target.value)}/></Field><Select label="دسته قطعه" value={categoryId} onChange={v => { setCategoryId(v); setModelId(""); setModelSearch(""); }}><option value="">انتخاب دسته سریال‌دار</option>{options.categories.filter(c => c.active && c.serialPolicy !== "NONE" && (c.id === categoryId || c.name.toLowerCase().includes(categorySearch.toLowerCase()))).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Field label="جستجوی مدل یا پارت‌نامبر"><Input value={modelSearch} onChange={e => setModelSearch(e.target.value)}/></Field><Select label="مدل قطعه" value={modelId} onChange={setModelId}><option value="">انتخاب مدل</option>{options.models.filter(p => p.id === modelId && !models.some(m => m.id === p.id)).map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}{models.map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select></div>
    <div className="grid gap-4 md:grid-cols-3"><Field label="تعداد قطعات"><Input type="number" min={1} max={500} value={count} onChange={e => resize(Number(e.target.value))}/></Field><DatePicker label="تاریخ تست" value={testedAt} onChange={value => setTestedAt(value)} required/><Field label="لاگ‌های کل گروه"><input type="file" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))}/></Field></div>
    <Field label="توضیحات گروه"><Input value={notes} onChange={e => setNotes(e.target.value)}/></Field>
    <p className="rounded-xl bg-muted p-3 text-sm leading-7">پس از هر اسکن Enter بزنید؛ مکان‌نما به ردیف بعد می‌رود. ثبت نهایی فقط با دکمه پایین انجام می‌شود. نتیجه رد، قطعه را با وضعیت معیوب ثبت می‌کند.</p>
    <div className="max-h-[32rem] overflow-auto"><table className="w-full text-right text-sm"><thead className="sticky top-0 bg-card"><tr>{["ردیف", "سریال", "نتیجه", "توضیح قطعه", "لاگ اختصاصی"].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{rows.map((row, index) => { const duplicate = matches.find(m => m.index === index); return <tr key={index} className="border-t border-border"><td className="p-2">{persianDigits(index + 1)}</td><td className="min-w-56 p-2"><Input ref={element => { inputs.current[index] = element; }} aria-label={`سریال ردیف ${index + 1}`} autoComplete="off" dir="ltr" required value={row.serial} aria-invalid={!!duplicate?.existing || !!duplicate?.repeatedInBatch} onChange={e => setRows(current => current.map((r, i) => i === index ? { ...r, serial: e.target.value } : r))} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); inputs.current[Math.min(index + 1, rows.length - 1)]?.focus(); } }}/>{duplicate?.repeatedInBatch && <p className="mt-1 text-xs text-danger">تکراری در همین گروه</p>}{duplicate?.existing && <p className="mt-1 text-xs leading-6 text-danger">قبلاً ثبت شده: {duplicate.existing.installedUnitLabel || duplicate.existing.batch.code} <a className="underline" href={`/tested-parts?part=${duplicate.existing.id}`} target="_blank" rel="noreferrer">مشاهده سابقه</a></p>}</td><td className="min-w-24 p-2"><select aria-label={`نتیجه ردیف ${index + 1}`} className="min-h-11 rounded-xl border border-border bg-card px-3" value={row.result} onChange={e => setRows(current => current.map((r, i) => i === index ? { ...r, result: e.target.value } : r))}><option value="PASS">قبول</option><option value="FAIL">رد</option></select></td><td className="min-w-40 p-2"><Input aria-label={`توضیح ردیف ${index + 1}`} value={row.notes} onChange={e => setRows(current => current.map((r, i) => i === index ? { ...r, notes: e.target.value } : r))}/></td><td className="max-w-52 p-2"><input aria-label={`لاگ ردیف ${index + 1}`} type="file" multiple className="max-w-48 text-xs" onChange={e => setRowFiles(current => ({ ...current, [index]: Array.from(e.target.files ?? []) }))}/></td></tr>; })}</tbody></table></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
    {checkFailed && <p role="alert" className="text-sm text-warning">بررسی لحظه‌ای سریال‌ها در دسترس نیست؛ هنگام ثبت دوباره سمت سرور بررسی می‌شوند.</p>}
    <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={busy || checking || !modelId || rows.some(r => !r.serial.trim()) || matches.some(m => m.existing || m.repeatedInBatch)}>{busy ? "در حال ثبت و بارگذاری…" : "ثبت نهایی گروه"}</Button><Button type="button" variant="outline" disabled={busy} onClick={onCancel}>انصراف</Button>{checking && <span role="status" className="text-xs text-muted-foreground">در حال بررسی سریال‌ها…</span>}</div>
  </form>;
}
