"use client";
import { useState } from "react";
import { Plus, Copy, Save, Trash2, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { jalaliDate, persianDigits } from "@/lib/date";
import { requestJson } from "@/modules/auth/client";
import { Field, Select, Check } from "./catalog-workspace";
import type { CatalogData, Bom } from "./types";
import type { BomRowInput } from "./schemas";

export function BomEditor({ data, reload }: { data: CatalogData; reload: () => Promise<void> }) {
  const [productId, setProductId] = useState(data.products[0]?.id ?? "");
  const [versionId, setVersionId] = useState("");
  const [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [rows, setRows] = useState<BomRowInput[]>([]), [reason, setReason] = useState(""), [customerId, setCustomerId] = useState(""), [orderReference, setOrderReference] = useState("");
  const [sourceId, setSourceId] = useState<string | null>(null), [expectedVersion, setExpectedVersion] = useState(0);
  const versions = data.boms.filter(b => b.productModelId === productId);
  const viewed = versions.find(b => b.id === versionId) ?? versions.find(b => !b.customerId && !b.orderReference) ?? versions[0];
  const product = data.products.find(p => p.id === productId);
  function newRow(): BomRowInput { return { categoryId: data.categories.find(c => c.active)?.id ?? "", partModelId: null, quantity: 1, optional: false, variable: true, alternativeIds: [], notes: "" }; }
  function begin(source?: Bom) {
    setSourceId(source?.id ?? null); setExpectedVersion(versions[0]?.version ?? 0);
    setRows(source ? source.rows.map(r => ({ categoryId: r.categoryId, partModelId: r.partModelId, quantity: r.quantity, optional: r.optional, variable: r.variable, alternativeIds: [...r.alternativeIds], notes: r.notes })) : [newRow()]);
    setReason(""); setCustomerId(source?.customerId ?? ""); setOrderReference(source?.orderReference ?? ""); setEditing(true); setError(""); setNotice("");
  }
  function change(index: number, values: Partial<BomRowInput>) { setRows(current => current.map((row, i) => i === index ? { ...row, ...values } : row)); }
  const cell = "p-3 align-top";
  return <div className="space-y-5">
    <div className="panel grid gap-4 p-5 md:grid-cols-2"><Select label="مدل محصول" value={productId} disabled={editing} onChange={id => { setProductId(id); setVersionId(""); setError(""); setNotice(""); }}><option value="">انتخاب محصول</option>{data.products.map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select><Select label="نسخه محفوظ LOM" disabled={editing || !versions.length} value={viewed?.id ?? ""} onChange={setVersionId}><option value="">انتخاب نسخه</option>{versions.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} — {b.customerId ? data.customers.find(c => c.id === b.customerId)?.name : b.orderReference ? b.orderReference : "استاندارد"} — {jalaliDate(b.createdAt)}</option>)}</Select></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-danger">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-success">{notice}</p>}
    {editing ? <form className="panel space-y-5 p-5" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError("");
      try {
        const result = await requestJson("/api/catalog/boms", "POST", { productModelId: productId, expectedLatestVersion: expectedVersion, derivedFromId: sourceId, customerId: customerId || null, orderReference, reason, rows });
        await reload(); setVersionId(result.id); setEditing(false); setNotice(`نسخه ${persianDigits(result.version)} منتشر شد. نسخه‌های قبلی محفوظ هستند.`);
      } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
    }}>
      <div><h2 className="text-lg font-bold">{sourceId ? "کپی و انتشار نسخه جدید" : "ایجاد اولین LOM"}</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">نسخه منتشرشده قابل ویرایش نیست. هر تغییر در نسخه تازه ثبت می‌شود؛ نسخه مرجع دستگاه‌های قبلی محفوظ می‌ماند.</p></div>
      <div className="grid gap-4 md:grid-cols-2"><Select label="مشتری (اختیاری)" value={customerId} disabled={!sourceId} onChange={setCustomerId}><option value="">LOM استاندارد</option>{data.customers.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><Field label="مرجع سفارش (اختیاری)"><Input value={orderReference} disabled={!sourceId} onChange={e => setOrderReference(e.target.value)}/></Field></div>
      <div className="space-y-4">{rows.map((row, index) => {
        const parts = data.parts.filter(p => p.categoryId === row.categoryId && p.active);
        const allowedIds = row.partModelId ? data.alternatives.filter(a => a.fromId === row.partModelId || a.toId === row.partModelId).map(a => a.fromId === row.partModelId ? a.toId : a.fromId) : parts.map(p => p.id);
        return <fieldset key={index} className="rounded-xl border border-border p-4"><legend className="px-2 text-sm font-bold">ردیف {persianDigits(index + 1)}</legend><div className="grid gap-4 md:grid-cols-3">
          <Select label="دسته" value={row.categoryId} onChange={v => change(index, { categoryId: v, partModelId: null, alternativeIds: [] })}><option value="">انتخاب دسته</option>{data.categories.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select label="قطعه پیش‌فرض" value={row.partModelId ?? ""} onChange={v => change(index, { partModelId: v || null, alternativeIds: [] })}><option value="">انتخاب هنگام تولید (متغیر)</option>{parts.map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select>
          <Field label="تعداد"><Input type="number" min={0} max={10000} required value={row.quantity} onChange={e => change(index, { quantity: Number(e.target.value) })}/></Field>
        </div><div className="mt-3 flex flex-wrap items-center gap-x-6"><Check label="انتخاب متغیر هنگام تولید" checked={row.variable} onChange={v => change(index, { variable: v })}/><Check label="ردیف اختیاری" checked={row.optional} onChange={v => change(index, { optional: v })}/><Button type="button" variant="ghost" aria-label={`حذف ردیف ${index + 1}`} onClick={() => setRows(current => current.filter((_, i) => i !== index))}><Trash2 size={17}/>حذف</Button></div>
        <Field label="توضیح ردیف"><Input value={row.notes} onChange={e => change(index, { notes: e.target.value })}/></Field>
        <details className="mt-3 text-sm"><summary className="cursor-pointer py-2">جایگزین‌های مجاز این ردیف ({persianDigits(row.alternativeIds.length)})</summary>{parts.filter(p => p.id !== row.partModelId && allowedIds.includes(p.id)).map(p => <Check key={p.id} label={`${p.partNumber} — ${p.name}`} checked={row.alternativeIds.includes(p.id)} onChange={v => change(index, { alternativeIds: v ? [...row.alternativeIds, p.id] : row.alternativeIds.filter(id => id !== p.id) })}/>)}<p className="mt-2 text-xs text-muted-foreground">برای قطعه ثابت، ابتدا ارتباط جایگزین را در کاتالوگ قطعه تعریف کنید.</p></details></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={rows.length >= 300} onClick={() => setRows(current => [...current, newRow()])}><Plus size={17}/>افزودن ردیف</Button>
      <Field label="دلیل ایجاد یا تغییر نسخه"><textarea required minLength={3} className="min-h-24 rounded-xl border border-border bg-card p-3" value={reason} onChange={e => setReason(e.target.value)}/></Field>
      <div className="flex flex-wrap gap-3 border-t border-border pt-4"><Button disabled={busy || !rows.length} type="submit"><Save size={17}/>{busy ? "در حال انتشار…" : "انتشار نسخه جدید"}</Button><Button disabled={busy} type="button" variant="outline" onClick={() => setEditing(false)}>انصراف</Button></div>
    </form> : <div className="panel p-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{product?.partNumber ?? "مدل محصول را انتخاب کنید"}{viewed && ` — نسخه ${persianDigits(viewed.version)}`}</h2>{viewed && <p className="mt-2 text-sm text-muted-foreground">{jalaliDate(viewed.createdAt)} · {viewed.reason}</p>}</div>{data.canManage && product?.active && <Button disabled={!data.categories.some(c => c.active)} onClick={() => begin(viewed)}>{viewed ? <Copy size={17}/> : <Plus size={17}/>} {viewed ? "کپی و تغییر LOM" : "ایجاد LOM"}</Button>}</div>
      {viewed ? <><p className="mb-4 flex items-center gap-2 rounded-xl bg-muted p-3 text-xs leading-6"><History size={16}/>این نسخه محفوظ است.{viewed.derivedFromId && ` مشتق از نسخه ${persianDigits(data.boms.find(b => b.id === viewed.derivedFromId)?.version ?? "—")}.`}{viewed.customerId && ` مشتری: ${data.customers.find(c => c.id === viewed.customerId)?.name}.`}{viewed.orderReference && ` مرجع سفارش: ${viewed.orderReference}.`}</p><div className="overflow-x-auto"><table className="w-full text-right text-sm"><thead><tr className="border-b border-border text-muted-foreground">{["دسته / قطعه", "پارت‌نامبر", "تعداد", "نوع ردیف", "جایگزین‌های مجاز", "توضیح"].map(h => <th key={h} className={cell}>{h}</th>)}</tr></thead><tbody>{viewed.rows.map((r, i) => <tr key={i} className="border-b border-border"><td className={cell}>{r.categoryName}<p className="mt-1 text-xs text-muted-foreground">{r.partName || "انتخاب هنگام تولید"}</p></td><td dir="ltr" className={cell}>{r.partNumber || "—"}</td><td className={cell}>{persianDigits(r.quantity)}</td><td className={cell}>{r.variable ? "متغیر" : "ثابت"}{r.optional && " / اختیاری"}</td><td className={cell}>{r.alternatives.map(a => <p key={a.id} dir="ltr">{a.partNumber}</p>)}</td><td className={`${cell} max-w-xs`}>{r.notes}</td></tr>)}</tbody></table></div></> : <p className="py-12 text-center text-sm leading-8 text-muted-foreground">برای این مدل هنوز LOM ثبت نشده است. اطلاعات کامل و تأییدشده را ثبت یا از Excel وارد کنید.</p>}
    </div>}
  </div>;
}
