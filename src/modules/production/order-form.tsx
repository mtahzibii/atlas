"use client";
import { SearchSelect } from "@/components/search-select";
import type { BomRowInput } from "@/modules/catalog/schemas";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import { DatePicker } from "@/components/date-picker";
import { families } from "@/modules/catalog/schemas";
import { currentJalaliDate } from "@/modules/tested-parts/policy";
import { purposeNeedsCustomer } from "./policy";
import { OrderPartsPreview } from "./order-parts-preview";
import { OrderConfirmation } from "./order-confirmation";
import { FileUpload } from "@/components/file-upload";
import { sendOrderFile, type ProductionOptions, type OrderPreview, type Order } from "./types";
type Line = { clientId:string; family: string; productModelId: string; bomVersionId: string; quantity: number; parentUnitId: string | null; parentLineIndex: number | null; parentUnitIndex: number; customRows?: BomRowInput[]; customEditing?: boolean };
let nextLineId=0;
const freshLine = (): Line => ({ clientId:String(++nextLineId),family: "", productModelId: "", bomVersionId: "", quantity: 1, parentUnitId: null, parentLineIndex: null, parentUnitIndex: 0 });
export function OrderForm({ options, onSaved, onCancel, existingOrder }: { existingOrder?: Order; options: ProductionOptions; onSaved: (number: string, id: string, uploadError: string) => Promise<void>; onCancel: () => void }) {
  const [customers,setCustomers]=useState(options.customers);
  useEffect(()=>{setCustomers(options.customers);},[options.customers]);
  useEffect(()=>{let active=true;const refresh=()=>{void requestJson("/api/production/options").then((o:ProductionOptions)=>{if(active)setCustomers(o.customers);}).catch(()=>{});};window.addEventListener("focus",refresh);return()=>{active=false;window.removeEventListener("focus",refresh);};},[]);
  const [number, setNumber] = useState(existingOrder?.number ?? ""), [customerId, setCustomerId] = useState(existingOrder?.customerId ?? ""), [purposeId, setPurposeId] = useState(existingOrder?.purpose.id ?? ""), [priority, setPriority] = useState(existingOrder?.priority ?? "NORMAL"), [dueAt, setDueAt] = useState(existingOrder?.dueAt?currentJalaliDate(new Date(existingOrder.dueAt)):""), [notes, setNotes] = useState(existingOrder?.notes ?? "");
  const [lines, setLines] = useState<Line[]>([freshLine()]);
  const customerName = customers.find(c=>c.id===customerId)?.name ?? "";
  const needsCustomer = purposeNeedsCustomer(options.purposes.find(p => p.id === purposeId));
  function changeCustomer(nextId: string) {
    setCustomerId(nextId);
    setLines(current => current.map(line => {
      const bom = options.boms.find(b => b.id === line.bomVersionId);
      const parent = options.parents.find(p => p.id === line.parentUnitId);
      return { ...line, bomVersionId: bom && (!bom.customerId || bom.customerId === nextId) ? line.bomVersionId : "", parentUnitId: parent && parent.customerId === (nextId ?? null) && (nextId || !customerName.trim()) ? line.parentUnitId : null };
    }));
  }
  const [files, setFiles] = useState<File[]>([]), [preview, setPreview] = useState<OrderPreview | null>(null), [confirmed, setConfirmed] = useState(false), [gapConfirmed, setGapConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const change = (index: number, values: Partial<Line>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...values } : line));
  function bomsFor(productId: string) { return options.boms.filter(b => b.productModelId === productId && (!b.customerId || b.customerId === customerId) && (!b.orderReference || b.orderReference.trim().toUpperCase() === number.normalize("NFKC").trim().toUpperCase())).sort((a, b) => b.version - a.version); }
  function changeProduct(index: number, family: string, productId = "") {
    setLines(current => current.map((line, i) => i === index ? { ...freshLine(), clientId:line.clientId, family, productModelId: productId, bomVersionId: (bomsFor(productId).find(b=>!b.customerId && !b.orderReference) ?? bomsFor(productId)[0])?.id ?? "" } : line.parentLineIndex === index ? { ...line, parentLineIndex: null, parentUnitIndex: 0 } : line));
  }
  const draft = () => ({ ...(existingOrder ? {existingOrderId:existingOrder.id,expectedOrderRevision:existingOrder.revision}:{}),number, customerId: needsCustomer ? customerId || null : null, purposeId, priority, dueAt, notes, lines: lines.map(({ family: _, customEditing: __,clientId:___, ...line }) => line) });
  return <form className="atlas-order-form panel p-4 sm:p-5" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (!preview) { setPreview(await requestJson("/api/production/preview", "POST", draft())); setConfirmed(false); setGapConfirmed(false); }
      else {
        const result = await requestJson("/api/production/orders", "POST", { order: draft(), expectedIdentifiers: preview.units.map(u => u.identifier), confirmIdentifiers: confirmed, acknowledgeGaps: gapConfirmed });
        let uploadError = ""; try { for (const file of files) await sendOrderFile(file, result.id); } catch (e) { uploadError = (e as Error).message; }
        await onSaved(result.number, result.id, uploadError);
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}><fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0">
    <div><h2 className="text-lg font-semibold">{preview ? "پیش‌نمایش سفارش" : "سفارش تولید جدید"}</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">{preview ? "۲. بررسی و تأیید سفارش" : "۱. مشخصات سفارش و دستگاه‌ها"}</p></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
    {!preview ? <>
      <div className="grid items-start gap-3 md:grid-cols-2"><Select disabled={!!existingOrder} label="هدف تولید" value={purposeId} onChange={id => { if(existingOrder)return;setPurposeId(id); if (!purposeNeedsCustomer(options.purposes.find(p => p.id === id))) changeCustomer(""); }}><option value="">ابتدا هدف تولید را انتخاب کنید</option>{options.purposes.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      {needsCustomer && <div className="max-w-xl space-y-2"><SearchSelect label="نام مشتری" value={customerId} disabled={!!existingOrder} onChange={changeCustomer} tolerance={3} options={[{value:"",label:"مشتری را انتخاب کنید"},...customers.filter(c=>c.active || c.id===customerId).map(c=>({value:c.id,label:c.name+(c.abbreviation?" · "+c.abbreviation:"")+(c.code?" · "+c.code:"")}))]}/><p className="text-xs leading-7 text-muted-foreground">در صورت عدم مشاهده نام مشتری جدید در لیست، ابتدا باید نام مشتری موردنظر به کاتالوگ لیست مشتریان افزوده شود.</p>{options.canCatalog && !existingOrder && <a href="/catalog?tab=customers" target="_blank" rel="noopener" className="text-xs text-primary underline">ثبت مشتری در کاتالوگ</a>}</div>}
      {purposeId && !needsCustomer && <p className="text-xs leading-7 text-muted-foreground">این سفارش بدون مشتری ایجاد می‌شود؛ بعداً می‌توانید از شناسنامه دستگاه، مشتری را تخصیص دهید.</p>}
      <div className="grid items-start gap-3 md:grid-cols-2"><Select disabled={!!existingOrder} label="اولویت" value={priority} onChange={v=>{if(!existingOrder)setPriority(v);}}><option value="LOW">کم</option><option value="NORMAL">عادی</option><option value="HIGH">زیاد</option><option value="URGENT">فوری</option></Select><fieldset disabled={!!existingOrder} className="m-0 min-w-0 border-0 p-0"><DatePicker label="تاریخ تحویل مورد انتظار" value={dueAt} onChange={setDueAt}/></fieldset></div>
      <div className="space-y-4">{lines.map((line, index) => {
        const product = options.products.find(p => p.id === line.productModelId);
        const boms = bomsFor(line.productModelId);
        const parentValue = line.parentUnitId ? `existing:${line.parentUnitId}` : line.parentLineIndex !== null ? `line:${line.parentLineIndex}:${line.parentUnitIndex}` : "";
        return <fieldset key={line.clientId} className="min-w-0 space-y-3 rounded-xl border border-border p-3 sm:p-4"><legend className="px-2 text-[13px] font-semibold">دستگاه {persianDigits(index + 1)}</legend><div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3"><Select label="نوع محصول" value={line.family} onChange={v => changeProduct(index, v)}><option value="">انتخاب نوع محصول</option>{families.map(family => <option key={family} value={family}>{family}</option>)}</Select><Select label="مدل محصول" value={line.productModelId} onChange={v => changeProduct(index, line.family, v)}><option value="">{line.family ? "انتخاب مدل محصول" : "ابتدا نوع محصول را انتخاب کنید"}</option>{options.products.filter(p => p.active && p.family === line.family).map(p => <option key={p.id} value={p.id}>{p.partNumber} — {p.name}</option>)}</Select><Select label="LOM" value={line.bomVersionId} onChange={v => change(index, { bomVersionId: v,customRows:undefined,customEditing:false })}><option value="">انتخاب لیست قطعات</option>{boms.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} {b.customerId || b.orderReference ? "(سفارشی)" : "(استاندارد)"}</option>)}</Select></div>
        {line.family && !options.products.some(p => p.active && p.family === line.family) && <p className="text-sm text-muted-foreground">برای این نوع محصول هنوز مدل فعالی ثبت نشده است؛ اطلاعات مدل و LOM را در کاتالوگ تکمیل کنید.</p>}
        {product && !boms.length && <p className="text-sm text-warning">لیست قطعات این محصول هنوز ثبت نشده است؛ آن را در کاتالوگ تکمیل کنید.</p>}
        {product && line.bomVersionId && <OrderPartsPreview key={line.bomVersionId} bomId={line.bomVersionId} productId={product.id} quantity={1} customRows={line.customRows} onCustomize={rows=>change(index,{customRows:rows,customEditing:false})} onEditingChange={value=>change(index,{customEditing:value})}/>}
        {product?.unitType === "DAE" && <><Select label={`والد DAE دستگاه ${index + 1}`} value={parentValue} onChange={v => { const [kind, a, b] = v.split(":"); change(index, { parentUnitId: kind === "existing" ? a : null, parentLineIndex: kind === "line" ? Number(a) : null, parentUnitIndex: kind === "line" ? Number(b) : 0 }); }}><option value="">بدون والد (فقط پیش‌تولید بدون مشتری)</option>{lines.flatMap((other, i) => options.products.find(p => p.id === other.productModelId)?.unitType === "DPE" ? Array.from({ length: Math.min(100, Math.max(0, other.quantity)) }, (_, j) => <option key={`line-${i}-${j}`} value={`line:${i}:${j}`}>DPE دستگاه {persianDigits(i + 1)}</option>) : [])}{options.parents.filter(p => (customerId ? p.customerId === customerId : !customerName.trim() && p.customerId === null)).map(p => <option key={p.id} value={`existing:${p.id}`}>{p.identifier}</option>)}</Select><p className="text-xs leading-7 text-warning">قطعات سمت DPE، شامل کارت MiniSAS و کابل خارجی، باید هنگام اتصال DAE نیز بررسی شوند.</p></>}
        <Button type="button" variant="ghost" disabled={lines.length <= 1} onClick={() => setLines(current => current.filter((_, i) => i !== index).map(l => ({ ...l, parentLineIndex: null, parentUnitId: l.parentUnitId }))) }><Trash2 size={16}/>حذف دستگاه</Button></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={lines.length >= 20} onClick={() => setLines(current => [...current, freshLine()])}><Plus size={16}/>افزودن دستگاه</Button>
      {lines.some(l => l.productModelId) && <FileUpload label="فرم سفارش تولید" files={files} onChange={setFiles} description="فرم مربوط به محصولات انتخاب‌شده را بارگذاری کنید. افزودن فرم از جزئیات سفارش هم امکان‌پذیر است و پیش از شروع مونتاژ لازم خواهد بود."/>}
      <Field label="توضیحات سفارش"><textarea readOnly={!!existingOrder} className="min-h-20 resize-y rounded-lg border border-border bg-card px-3 py-2" value={notes} onChange={e => setNotes(e.target.value)}/></Field>
    </> : <>
      <OrderConfirmation preview={preview} files={files}/>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم</label>
      {preview.hasGap && <label className="flex min-h-11 items-center gap-3 text-sm text-warning"><input type="checkbox" required checked={gapConfirmed} onChange={e => setGapConfirmed(e.target.checked)}/>هشدار فاصله در شماره‌ها را بررسی و تأیید کردم</label>}
      <Button type="button" variant="outline" onClick={() => setPreview(null)}>مرحله قبل و اصلاح</Button>
    </>}
    <div className="flex flex-wrap gap-3 border-t border-border pt-4"><Button type="submit" disabled={busy || !purposeId || !!preview && (!confirmed || preview.hasGap && !gapConfirmed) || !preview && lines.some(l => !l.productModelId || !l.bomVersionId || !!l.customEditing) || needsCustomer && !customerId}>{busy ? "در حال پردازش…" : preview ? "ثبت نهایی سفارش" : "مرحله بعد"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div>
  </fieldset></form>;
}
