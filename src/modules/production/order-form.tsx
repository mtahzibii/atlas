"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { DatePicker } from "@/components/date-picker";
import { families } from "@/modules/catalog/schemas";
import { purposeNeedsCustomer } from "./policy";
import { OrderPartsPreview } from "./order-parts-preview";
import { OrderConfirmation } from "./order-confirmation";
import { FileUpload } from "@/components/file-upload";
import { sendOrderFile, type ProductionOptions, type OrderPreview } from "./types";
type Line = { family: string; productModelId: string; bomVersionId: string; quantity: number; parentUnitId: string | null; parentLineIndex: number | null; parentUnitIndex: number };
const freshLine = (): Line => ({ family: "", productModelId: "", bomVersionId: "", quantity: 1, parentUnitId: null, parentLineIndex: null, parentUnitIndex: 0 });
export function OrderForm({ options, onSaved, onCancel }: { options: ProductionOptions; onSaved: (number: string, id: string, uploadError: string) => Promise<void>; onCancel: () => void }) {
  const [number, setNumber] = useState(""), [customerName, setCustomerName] = useState(""), [purposeId, setPurposeId] = useState(""), [priority, setPriority] = useState("NORMAL"), [dueAt, setDueAt] = useState(""), [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([freshLine()]);
  const customerId = options.customers.find(c => c.active && c.name === customerName.normalize("NFKC").trim())?.id ?? "";
  const needsCustomer = purposeNeedsCustomer(options.purposes.find(p => p.id === purposeId));
  function changeCustomer(name: string) {
    const nextId = options.customers.find(c => c.active && c.name === name.normalize("NFKC").trim())?.id;
    setCustomerName(name);
    setLines(current => current.map(line => {
      const bom = options.boms.find(b => b.id === line.bomVersionId);
      const parent = options.parents.find(p => p.id === line.parentUnitId);
      return { ...line, bomVersionId: bom && (!bom.customerId || bom.customerId === nextId) ? line.bomVersionId : "", parentUnitId: parent && parent.customerId === (nextId ?? null) && (nextId || !name.trim()) ? line.parentUnitId : null };
    }));
  }
  const [files, setFiles] = useState<File[]>([]), [preview, setPreview] = useState<OrderPreview | null>(null), [confirmed, setConfirmed] = useState(false), [gapConfirmed, setGapConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const change = (index: number, values: Partial<Line>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...values } : line));
  function bomsFor(productId: string) { return options.boms.filter(b => b.productModelId === productId && (!b.customerId || b.customerId === customerId) && (!b.orderReference || b.orderReference.trim().toUpperCase() === number.normalize("NFKC").trim().toUpperCase())).sort((a, b) => b.version - a.version); }
  function changeProduct(index: number, family: string, productId = "") {
    setLines(current => current.map((line, i) => i === index ? { ...freshLine(), family, productModelId: productId, bomVersionId: bomsFor(productId)[0]?.id ?? "" } : line.parentLineIndex === index ? { ...line, parentLineIndex: null, parentUnitIndex: 0 } : line));
  }
  const draft = () => ({ number, customerId: needsCustomer ? customerId || null : null, customerName: needsCustomer ? customerName : "", purposeId, priority, dueAt, notes, lines: lines.map(({ family: _, ...line }) => line) });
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
    <div><h2 className="text-xl font-bold">{preview ? "پیش‌نمایش سفارش" : "سفارش تولید جدید"}</h2><p className="mt-2 text-sm leading-7 text-muted-foreground">{preview ? "۲. بررسی و تأیید سفارش" : "۱. مشخصات سفارش و دستگاه‌ها"}</p></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
    {!preview ? <>
      <div className="grid items-start gap-4 md:grid-cols-2"><Select label="هدف تولید" value={purposeId} onChange={id => { setPurposeId(id); if (!purposeNeedsCustomer(options.purposes.find(p => p.id === id))) changeCustomer(""); }}><option value="">ابتدا هدف تولید را انتخاب کنید</option>{options.purposes.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      <div className="grid items-start gap-4 md:grid-cols-2"><Field label="شماره سفارش"><Input required value={number} onChange={e => setNumber(e.target.value)} dir="ltr"/></Field>{needsCustomer && <div className="space-y-2"><Field label="نام مشتری"><Input required list="order-customer-names" placeholder="مثلاً امور مالیاتی بیرجند" value={customerName} maxLength={300} onChange={e => changeCustomer(e.target.value)}/></Field><datalist id="order-customer-names">{options.customers.filter(c => c.active).map(c => <option key={c.id} value={c.name}/>)}</datalist><p className="text-xs leading-6 text-muted-foreground">نام مشتری را بنویسید یا از پیشنهادها انتخاب کنید.</p></div>}</div>
      {purposeId && !needsCustomer && <p className="text-xs leading-7 text-muted-foreground">این سفارش بدون مشتری ایجاد می‌شود؛ بعداً می‌توانید از شناسنامه دستگاه، مشتری را تخصیص دهید.</p>}
      <div className="grid items-start gap-4 md:grid-cols-2"><Select label="اولویت" value={priority} onChange={setPriority}><option value="LOW">کم</option><option value="NORMAL">عادی</option><option value="HIGH">زیاد</option><option value="URGENT">فوری</option></Select><DatePicker label="تاریخ تحویل مورد انتظار" value={dueAt} onChange={setDueAt}/></div>
      <div className="space-y-4">{lines.map((line, index) => {
        const product = options.products.find(p => p.id === line.productModelId);
        const boms = bomsFor(line.productModelId);
        const parentValue = line.parentUnitId ? `existing:${line.parentUnitId}` : line.parentLineIndex !== null ? `line:${line.parentLineIndex}:${line.parentUnitIndex}` : "";
        return <fieldset key={index} className="min-w-0 space-y-4 rounded-xl border border-border p-4"><legend className="px-2 text-sm font-bold">سفارش {persianDigits(index + 1)}</legend><div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4"><Select label="نوع محصول" value={line.family} onChange={v => changeProduct(index, v)}><option value="">انتخاب نوع محصول</option>{families.map(family => <option key={family} value={family}>{family}</option>)}</Select><Select label="مدل محصول" value={line.productModelId} onChange={v => changeProduct(index, line.family, v)}><option value="">{line.family ? "انتخاب مدل محصول" : "ابتدا نوع محصول را انتخاب کنید"}</option>{options.products.filter(p => p.active && p.family === line.family).map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select><Select label="LOM" value={line.bomVersionId} onChange={v => change(index, { bomVersionId: v })}><option value="">انتخاب لیست قطعات</option>{boms.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} {b.customerId || b.orderReference ? "(سفارشی)" : "(استاندارد)"}</option>)}</Select><Field label="تعداد"><Input type="number" min={1} max={100} required value={line.quantity} onChange={e => change(index, { quantity: Number(e.target.value) })}/></Field></div>
        {line.family && !options.products.some(p => p.active && p.family === line.family) && <p className="text-sm text-muted-foreground">برای این نوع محصول هنوز مدل فعالی ثبت نشده است؛ اطلاعات مدل و LOM را در کاتالوگ تکمیل کنید.</p>}
        {product && !boms.length && <p className="text-sm text-warning">لیست قطعات این محصول هنوز ثبت نشده است؛ آن را در کاتالوگ تکمیل کنید.</p>}
        {product && line.bomVersionId && <OrderPartsPreview bomId={line.bomVersionId} productId={product.id} quantity={line.quantity}/>}
        {product?.unitType === "DAE" && <><Select label={`والد DAE سفارش ${index + 1}`} value={parentValue} onChange={v => { const [kind, a, b] = v.split(":"); change(index, { parentUnitId: kind === "existing" ? a : null, parentLineIndex: kind === "line" ? Number(a) : null, parentUnitIndex: kind === "line" ? Number(b) : 0 }); }}><option value="">بدون والد (فقط پیش‌تولید بدون مشتری)</option>{lines.flatMap((other, i) => options.products.find(p => p.id === other.productModelId)?.unitType === "DPE" ? Array.from({ length: Math.min(100, Math.max(0, other.quantity)) }, (_, j) => <option key={`line-${i}-${j}`} value={`line:${i}:${j}`}>DPE سفارش {persianDigits(i + 1)} دستگاه {persianDigits(j + 1)}</option>) : [])}{options.parents.filter(p => (customerId ? p.customerId === customerId : !customerName.trim() && p.customerId === null)).map(p => <option key={p.id} value={`existing:${p.id}`}>{p.identifier}</option>)}</Select><p className="text-xs leading-7 text-warning">قطعات سمت DPE، شامل کارت MiniSAS و کابل خارجی، باید هنگام اتصال DAE نیز بررسی شوند.</p></>}
        <Button type="button" variant="ghost" disabled={lines.length <= 1} onClick={() => setLines(current => current.filter((_, i) => i !== index).map(l => ({ ...l, parentLineIndex: null, parentUnitId: l.parentUnitId }))) }><Trash2 size={16}/>حذف سفارش</Button></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={lines.length >= 20} onClick={() => setLines(current => [...current, freshLine()])}><Plus size={16}/>افزودن سفارش</Button>
      {lines.some(l => l.productModelId) && <FileUpload label="فرم سفارش تولید" files={files} onChange={setFiles} description="فرم مربوط به محصولات انتخاب‌شده را بارگذاری کنید. افزودن فرم از جزئیات سفارش هم امکان‌پذیر است و پیش از شروع مونتاژ لازم خواهد بود."/>}
      <Field label="توضیحات سفارش"><textarea className="min-h-24 rounded-xl border border-border bg-card p-3" value={notes} onChange={e => setNotes(e.target.value)}/></Field>
    </> : <>
      <OrderConfirmation preview={preview} files={files}/>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم</label>
      {preview.hasGap && <label className="flex min-h-11 items-center gap-3 text-sm text-warning"><input type="checkbox" required checked={gapConfirmed} onChange={e => setGapConfirmed(e.target.checked)}/>هشدار فاصله در شماره‌ها را بررسی و تأیید کردم</label>}
      <Button type="button" variant="outline" onClick={() => setPreview(null)}>مرحله قبل و اصلاح</Button>
    </>}
    <div className="flex flex-wrap gap-3 border-t border-border pt-4"><Button type="submit" disabled={busy || !purposeId || !!preview && (!confirmed || preview.hasGap && !gapConfirmed) || !preview && lines.some(l => !l.productModelId || !l.bomVersionId)}>{busy ? "در حال پردازش…" : preview ? "ثبت نهایی سفارش" : "مرحله بعد"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div>
  </fieldset></form>;
}
