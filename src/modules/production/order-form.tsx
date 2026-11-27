"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { DatePicker } from "@/components/date-picker";
import { sendOrderFile, type ProductionOptions } from "./types";
type Line = { productModelId: string; bomVersionId: string; quantity: number; parentUnitId: string | null; parentLineIndex: number | null; parentUnitIndex: number };
const freshLine = (): Line => ({ productModelId: "", bomVersionId: "", quantity: 1, parentUnitId: null, parentLineIndex: null, parentUnitIndex: 0 });
type Preview = { hasGap: boolean; warnings: string[]; units: { identifier: string; product: string; unitType: string; line: number; ordinal: number; parentId: string | null; parentIdentifier: string | null }[] };
export function OrderForm({ options, onSaved, onCancel }: { options: ProductionOptions; onSaved: (number: string, id: string, uploadError: string) => Promise<void>; onCancel: () => void }) {
  const [number, setNumber] = useState(""), [customerName, setCustomerName] = useState(""), [purposeId, setPurposeId] = useState(options.purposes.find(p => p.code === "CUSTOMER_ORDER" && p.active)?.id ?? ""), [priority, setPriority] = useState("NORMAL"), [dueAt, setDueAt] = useState(""), [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([freshLine()]);
  const customerId = options.customers.find(c => c.active && c.name === customerName.normalize("NFKC").trim())?.id ?? "";
  const needsCustomer = options.purposes.find(p => p.id === purposeId)?.requiresCustomer ?? false;
  function changeCustomer(name: string) {
    const nextId = options.customers.find(c => c.active && c.name === name.normalize("NFKC").trim())?.id;
    setCustomerName(name);
    setLines(current => current.map(line => {
      const bom = options.boms.find(b => b.id === line.bomVersionId);
      const parent = options.parents.find(p => p.id === line.parentUnitId);
      return { ...line, bomVersionId: bom && (!bom.customerId || bom.customerId === nextId) ? line.bomVersionId : "", parentUnitId: parent && parent.customerId === (nextId ?? null) && (nextId || !name.trim()) ? line.parentUnitId : null };
    }));
  }
  const [files, setFiles] = useState<File[]>([]), [preview, setPreview] = useState<Preview | null>(null), [confirmed, setConfirmed] = useState(false), [gapConfirmed, setGapConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const change = (index: number, values: Partial<Line>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...values } : line));
  const draft = () => ({ number, customerId: customerId || null, customerName, purposeId, priority, dueAt, notes, lines });
  return <form className="panel p-5" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (!preview) { setPreview(await requestJson("/api/production/preview", "POST", draft())); setConfirmed(false); setGapConfirmed(false); }
      else {
        const result = await requestJson("/api/production/orders", "POST", { order: draft(), expectedIdentifiers: preview.units.map(u => u.identifier), confirmIdentifiers: confirmed, acknowledgeGaps: gapConfirmed });
        let uploadError = ""; try { for (const file of files) await sendOrderFile(file, result.id); } catch (e) { uploadError = (e as Error).message; }
        await onSaved(result.number, result.id, uploadError);
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}><fieldset disabled={busy} className="m-0 min-w-0 space-y-5 border-0 p-0">
    <div><h2 className="text-xl font-bold">سفارش تولید جدید</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">{preview ? "۲. بررسی و تأیید شناسه‌ها" : "۱. مشخصات سفارش و دستگاه‌ها"}</p></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
    {!preview ? <>
      <div className="grid gap-4 md:grid-cols-2"><Field label="شماره سفارش"><Input required value={number} onChange={e => setNumber(e.target.value)} dir="ltr"/></Field><Field label="نام مشتری"><Input aria-label="نام مشتری" required={needsCustomer} list="order-customer-names" placeholder="مثلاً امور مالیاتی بیرجند" value={customerName} maxLength={300} onChange={e => changeCustomer(e.target.value)}/><datalist id="order-customer-names">{options.customers.filter(c => c.active).map(c => <option key={c.id} value={c.name}/>)}</datalist><span className="text-xs leading-6 text-muted-foreground">نام مشتری را بنویسید یا از پیشنهادها انتخاب کنید.{!needsCustomer && " برای این هدف تولید، مشتری اختیاری است."}</span></Field><Select label="هدف تولید" value={purposeId} onChange={setPurposeId}><option value="">انتخاب هدف</option>{options.purposes.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select><Select label="اولویت" value={priority} onChange={setPriority}><option value="LOW">کم</option><option value="NORMAL">عادی</option><option value="HIGH">زیاد</option><option value="URGENT">فوری</option></Select><DatePicker label="تاریخ تحویل مورد انتظار" value={dueAt} onChange={setDueAt}/></div>
      <div className="space-y-4">{lines.map((line, index) => {
        const product = options.products.find(p => p.id === line.productModelId);
        const boms = options.boms.filter(b => b.productModelId === line.productModelId && (!b.customerId || b.customerId === customerId) && (!b.orderReference || b.orderReference.trim().toUpperCase() === number.trim().toUpperCase()));
        const parentValue = line.parentUnitId ? `existing:${line.parentUnitId}` : line.parentLineIndex !== null ? `line:${line.parentLineIndex}:${line.parentUnitIndex}` : "";
        return <fieldset key={index} className="space-y-4 rounded-xl border border-border p-4"><legend className="px-2 text-sm font-bold">ردیف {persianDigits(index + 1)}</legend><div className="grid gap-4 md:grid-cols-3"><Select label="مدل محصول" value={line.productModelId} onChange={v => change(index, { ...freshLine(), productModelId: v })}><option value="">انتخاب مدل محصول</option>{options.products.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.partNumber} / {p.unitType}</option>)}</Select><Select label="LOM" value={line.bomVersionId} onChange={v => change(index, { bomVersionId: v })}><option value="">انتخاب لیست قطعات</option>{boms.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} {b.customerId || b.orderReference ? "(سفارشی)" : "(استاندارد)"}</option>)}</Select><Field label="تعداد"><Input type="number" min={1} max={100} required value={line.quantity} onChange={e => change(index, { quantity: Number(e.target.value) })}/></Field></div>
        {product && !boms.length && <p className="text-sm text-warning">لیست قطعات این محصول هنوز ثبت نشده است؛ آن را در کاتالوگ تکمیل کنید.</p>}
        {product?.unitType === "DAE" && <><Select label={`والد DAE ردیف ${index + 1}`} value={parentValue} onChange={v => { const [kind, a, b] = v.split(":"); change(index, { parentUnitId: kind === "existing" ? a : null, parentLineIndex: kind === "line" ? Number(a) : null, parentUnitIndex: kind === "line" ? Number(b) : 0 }); }}><option value="">بدون والد (فقط پیش‌تولید بدون مشتری)</option>{lines.flatMap((other, i) => options.products.find(p => p.id === other.productModelId)?.unitType === "DPE" ? Array.from({ length: Math.min(100, Math.max(0, other.quantity)) }, (_, j) => <option key={`line-${i}-${j}`} value={`line:${i}:${j}`}>DPE همین سفارش، ردیف {persianDigits(i + 1)} دستگاه {persianDigits(j + 1)}</option>) : [])}{options.parents.filter(p => (customerId ? p.customerId === customerId : !customerName.trim() && p.customerId === null)).map(p => <option key={p.id} value={`existing:${p.id}`}>{p.identifier}</option>)}</Select><p className="text-xs leading-7 text-warning">قطعات سمت DPE، شامل کارت MiniSAS و کابل خارجی، باید هنگام اتصال DAE نیز بررسی شوند.</p></>}
        <Button type="button" variant="ghost" disabled={lines.length <= 1} onClick={() => setLines(current => current.filter((_, i) => i !== index).map(l => ({ ...l, parentLineIndex: null, parentUnitId: l.parentUnitId }))) }><Trash2 size={16}/>حذف ردیف</Button></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={lines.length >= 20} onClick={() => setLines(current => [...current, freshLine()])}><Plus size={16}/>افزودن ردیف سفارش</Button>
      {lines.some(l => l.productModelId) && <div className="space-y-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 p-4"><Field label="فرم سفارش تولید"><input type="file" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))}/></Field><p className="text-xs leading-7 text-muted-foreground">فرم مربوط به محصولات انتخاب‌شده را بارگذاری کنید. افزودن فرم از جزئیات سفارش هم امکان‌پذیر است و پیش از شروع مونتاژ لازم خواهد بود.</p>{files.length > 0 && <ul className="space-y-1 text-sm">{files.map((f, i) => <li key={i}>{f.name}</li>)}</ul>}</div>}
      <Field label="توضیحات سفارش"><textarea className="min-h-24 rounded-xl border border-border bg-card p-3" value={notes} onChange={e => setNotes(e.target.value)}/></Field>
    </> : <>
      <p className="text-sm leading-8">سفارش <b dir="ltr">{number}</b> برای <b>{customerName || "بدون مشتری"}</b> با {persianDigits(preview.units.length)} دستگاه ثبت خواهد شد. صدور شناسه‌ها در ثبت نهایی انجام می‌شود؛ در صورت ثبت هم‌زمان سفارش دیگر، پیش‌نمایش تازه لازم خواهد بود.</p>
      {preview.warnings.map(w => <p key={w} className="rounded-xl bg-amber-50 p-3 text-sm text-warning">{w}</p>)}
      <div className="max-h-96 overflow-auto"><table className="w-full text-right text-sm"><thead><tr>{["شناسه پیشنهادی", "مدل", "نوع", "والد"].map(h => <th key={h} className="p-3">{h}</th>)}</tr></thead><tbody>{preview.units.map(u => <tr key={u.identifier} className="border-t border-border"><td dir="ltr" className="p-3">{u.identifier}</td><td className="p-3">{u.product}</td><td className="p-3">{u.unitType}</td><td className="p-3">{u.parentIdentifier || options.parents.find(p => p.id === u.parentId)?.identifier || "—"}</td></tr>)}</tbody></table></div>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم</label>
      {preview.hasGap && <label className="flex min-h-11 items-center gap-3 text-sm text-warning"><input type="checkbox" required checked={gapConfirmed} onChange={e => setGapConfirmed(e.target.checked)}/>هشدار فاصله در شماره‌ها را بررسی و تأیید کردم</label>}
      <Button type="button" variant="outline" onClick={() => setPreview(null)}>بازگشت و اصلاح / پیش‌نمایش تازه</Button>
    </>}
    <div className="flex flex-wrap gap-3 border-t border-border pt-4"><Button type="submit" disabled={busy || !preview && lines.some(l => !l.productModelId || !l.bomVersionId)}>{busy ? "در حال پردازش…" : preview ? "ثبت نهایی سفارش و دستگاه‌ها" : "بررسی و پیشنهاد شناسه‌ها"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div>
  </fieldset></form>;
}
