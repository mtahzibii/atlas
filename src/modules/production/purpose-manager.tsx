"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestJson } from "@/modules/auth/client";
import { purposeDefaults } from "./policy";
import type { Purpose } from "./types";

export function PurposeManager({ initial }: { initial: Purpose[] }) {
  const [items, setItems] = useState(initial);
  const [draft, setDraft] = useState<Purpose | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function edit(purpose: Purpose) {
    setDraft({ ...purpose });
    setError("");
    setNotice("");
  }
  async function save(purpose: Purpose) {
    const name = purpose.name.trim();
    setError("");
    setNotice("");
    if (items.some(item => item.id !== purpose.id && item.name === name)) {
      setError("این نام قبلاً ثبت شده است.");
      return;
    }
    setBusy(true);
    try {
      const url = "/api/production/purposes";
      const result: Purpose = await requestJson(purpose.id ? url + "/" + purpose.id : url, purpose.id ? "PATCH" : "POST", { ...purpose, name });
      setItems(rows => [...rows.filter(row => row.id !== result.id), result].sort((a,b) => a.name.localeCompare(b.name, "fa")));
      setDraft(null);
      setNotice("هدف تولید ذخیره شد.");
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }
  return <section className="panel space-y-4 p-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">مدیریت اهداف تولید</h2>
      <Button disabled={busy || !!draft} onClick={() => edit({ id: "", code: "", name: "", requiresCustomer: false, active: true })}>افزودن هدف تولید</Button>
    </header>
    {draft && <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={event => { event.preventDefault(); void save(draft); }}>
      <label className="block space-y-1 text-sm"><span>نام هدف تولید</span><Input autoFocus required maxLength={200} disabled={busy} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })}/></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.requiresCustomer} disabled={busy || purposeDefaults.some(item => item.code === draft.code)} onChange={event => setDraft({ ...draft, requiresCustomer: event.target.checked })}/>انتخاب مشتری الزامی است</label>
      <div className="flex gap-2"><Button type="submit" disabled={busy || !draft.name.trim()}>ذخیره</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>انصراف</Button></div>
    </form>}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    <p role="status" className="text-sm text-muted-foreground">{notice || "هدف غیرفعال از گزینه‌های ثبت جدید کنار گذاشته می‌شود و در سوابق قابل مشاهده است."}</p>
    <ul className="divide-y divide-border">{items.map(purpose => <li key={purpose.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div><strong className="text-sm">{purpose.name}</strong>{!purpose.active && <span className="ms-2 text-xs text-muted-foreground">غیرفعال</span>}</div>
      <div className="flex gap-2"><Button variant="outline" disabled={busy || !!draft} aria-label={'ویرایش ' + purpose.name} onClick={() => edit(purpose)}>ویرایش</Button>
        <Button variant="ghost" disabled={busy || !!draft} aria-label={(purpose.active ? 'غیرفعال کردن ' : 'فعال کردن ') + purpose.name} onClick={() => void save({ ...purpose, active: !purpose.active })}>{purpose.active ? "غیرفعال کردن" : "فعال کردن"}</Button></div>
    </li>)}</ul>
  </section>;
}
