"use client";
import { SearchSelect } from "@/components/search-select";
import type { BomRowInput } from "@/modules/catalog/schemas";
import { useEffect, useRef, useState } from "react";
import { Info, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, Select } from "@/modules/tested-parts/controls";
import { requestJson } from "@/modules/auth/client";
import { latinDigits, persianDigits } from "@/lib/date";
import { DatePicker } from "@/components/date-picker";
import { families } from "@/modules/catalog/schemas";
import { currentJalaliDate } from "@/modules/tested-parts/policy";
import { purposeNeedsCustomer } from "./policy";
import { OrderPartsPreview } from "./order-parts-preview";
import { OrderConfirmation } from "./order-confirmation";
import { FileUpload } from "@/components/file-upload";
import { sendOrderFile, type ProductionOptions, type OrderPreview, type Order } from "./types";
type Line = { productionId?:number; clientId:string; family: string; productModelId: string; bomVersionId: string; quantity: number; parentUnitId: string | null; parentLineIndex: number | null; parentUnitIndex: number; customRows?: BomRowInput[]; customEditing?: boolean };
let nextLineId=0;
const freshLine = (): Line => ({ clientId:String(++nextLineId),family: "", productModelId: "", bomVersionId: "", quantity: 1, parentUnitId: null, parentLineIndex: null, parentUnitIndex: 0 });
export function OrderForm({ options, onSaved, onCancel, existingOrder }: { existingOrder?: Order; options: ProductionOptions; onSaved: (number: string, id: string, uploadError: string) => Promise<void>; onCancel: () => void }) {
  const [customers,setCustomers]=useState(options.customers);
  useEffect(()=>{setCustomers(options.customers);},[options.customers]);
  useEffect(()=>{let active=true;const refresh=()=>{void requestJson("/api/production/options").then((o:ProductionOptions)=>{if(active)setCustomers(o.customers);}).catch(()=>{});};window.addEventListener("focus",refresh);return()=>{active=false;window.removeEventListener("focus",refresh);};},[]);
  const [number, setNumber] = useState(existingOrder?.productionNumber ?? ""), [customerId, setCustomerId] = useState(existingOrder?.customerId ?? ""), [purposeId, setPurposeId] = useState(existingOrder?.purpose.id ?? ""), [priority, setPriority] = useState(existingOrder?.priority ?? "NORMAL"), [dueAt, setDueAt] = useState(existingOrder?.dueAt?currentJalaliDate(new Date(existingOrder.dueAt)):""), [notes, setNotes] = useState(existingOrder?.notes ?? "");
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
  const [hasForm,setHasForm] = useState(false);
  const [files, setFiles] = useState<File[]>([]), [preview, setPreview] = useState<OrderPreview | null>(null), [confirmed, setConfirmed] = useState(false), [gapConfirmed, setGapConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const change = (index: number, values: Partial<Line>) => setLines(current => current.map((line, i) => i === index ? { ...line, ...values } : line));
  function bomsFor(productId: string) { return options.boms.filter(b => b.productModelId === productId && (!b.customerId || b.customerId === customerId) && (!b.orderReference || b.orderReference.trim().toUpperCase() === number.normalize("NFKC").trim().toUpperCase())).sort((a, b) => b.version - a.version); }
  function changeProduct(index: number, family: string, productId = "") {
    setLines(current => current.map((line, i) => i === index ? { ...freshLine(), productionId:line.productionId, clientId:line.clientId, family, productModelId: productId, bomVersionId: bomsFor(productId)[0]?.id ?? "" } : line.parentLineIndex === index ? { ...line, parentLineIndex: null, parentUnitIndex: 0 } : line));
  }
  const draft = () => ({ ...(existingOrder ? {existingOrderId:existingOrder.id,expectedOrderRevision:existingOrder.revision}:{}),productionNumber:number, customerId: needsCustomer ? customerId || null : null, purposeId, priority, dueAt, notes, lines: lines.map(({ family: _, customEditing: __,clientId:___, ...line }) => line) });

  const [choosing, setChoosing] = useState(false);
  const step = preview ? 2 : choosing ? 1 : 0;
  const heading = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current === step && !error) return;
    lastStep.current = step;
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView({block:"start"});
  }, [step,error]);
  function goBack(index:number) {
    if(lines.some(line=>line.customEditing)) {
      setError("ابتدا ویرایش LOM را تکمیل کنید یا تیک سفارشی‌سازی را بردارید.");
      return;
    }
    setError(""); setConfirmed(false); setGapConfirmed(false); setPreview(null); setChoosing(index===1);
  }
  const titles = ["اطلاعات سفارش","تعیین دستگاه","بازبینی و ثبت"];
  return <form className="atlas-order-form panel p-4 sm:p-5" onSubmit={async e => {
    e.preventDefault();
    if (busy || !purposeId || (needsCustomer && !customerId)) return;
    if (!choosing && hasForm && (!number.trim() || !files.length)) {setError("شماره سفارش تولید را وارد و فرم سفارش تولید را بارگذاری کنید.");return;}
    if (!choosing) {setChoosing(true); setError(""); return;}
    setBusy(true); setError("");
    try {
      if (!preview) {
        if(lines.some(l=>!l.productionId)) throw new Error("برای هر دستگاه شناسه تولید عددی و مثبت وارد کنید.");
        if(new Set(lines.map(l=>l.productionId)).size!==lines.length) throw new Error("شناسه تولید دستگاه‌ها باید متفاوت باشد.");
        setPreview(await requestJson("/api/production/preview", "POST", draft())); setConfirmed(false); setGapConfirmed(false); }
      else {
        const result = await requestJson("/api/production/orders", "POST", { order: draft(), expectedIdentifiers: preview.units.map(u => u.identifier), confirmIdentifiers: confirmed, acknowledgeGaps: gapConfirmed });
        let uploadError = ""; try { for (const file of files) await sendOrderFile(file, result.id); } catch (e) { uploadError = (e as Error).message; }
        await onSaved(result.number, result.id, uploadError);
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }}><fieldset disabled={busy} className="m-0 min-w-0 space-y-4 border-0 p-0">
    <ol aria-label="مسیر ثبت سفارش" className="grid grid-cols-3 gap-2 text-xs sm:text-sm">
      {titles.map((label,i)=><li key={label} aria-current={step===i?"step":undefined}>
        <button type="button" disabled={i>=step} onClick={()=>goBack(i)}
          className={"flex h-full w-full flex-col items-center justify-center gap-2 rounded-xl border px-1 py-3 sm:flex-row "+(i===step?"border-primary bg-primary/5 font-bold text-primary":i<step?"border-border text-primary hover:bg-muted":"border-border text-muted-foreground")}>
          <span className={"grid size-6 shrink-0 place-items-center rounded-full "+(i<=step?"bg-primary text-primary-foreground":"bg-muted")}>{i<step?"✓":persianDigits(i+1)}</span>{label}
        </button>
      </li>)}
    </ol>
    <h2 tabIndex={-1} ref={heading} className="scroll-mt-24 text-base font-bold outline-none">{titles[step]}</h2>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-danger">{error}</p>}
    {!preview ? <>
      {!choosing ? <div className="space-y-4">
      <div className="grid items-start gap-3 md:grid-cols-2"><Select disabled={!!existingOrder} label="هدف تولید" value={purposeId} onChange={id => { if(existingOrder)return;setPurposeId(id); if (!purposeNeedsCustomer(options.purposes.find(p => p.id === id))) changeCustomer(""); }}><option value="">ابتدا هدف تولید را انتخاب کنید</option>{options.purposes.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
      {needsCustomer && <div className="relative min-w-0">
        <SearchSelect label="نام مشتری" value={customerId} disabled={!!existingOrder} onChange={changeCustomer} tolerance={3} options={[{value:"",label:"مشتری را انتخاب کنید"},...customers.filter(c=>c.active || c.id===customerId).map(c=>({value:c.id,label:c.name+(c.abbreviation?" · "+c.abbreviation:"")+(c.code?" · "+c.code:"")}))]}/>
        {!existingOrder && <div className="group/help absolute start-20 top-0">
          <button type="button" aria-label="راهنمای انتخاب مشتری" aria-describedby="customer-hint"
            className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-primary focus-visible:ring-2 focus-visible:ring-primary"
            onKeyDown={e=>{if(e.key==="Escape")e.currentTarget.blur();}}>
            <Info size={15} aria-hidden/>
          </button>
          <span id="customer-hint" role="tooltip" className="invisible absolute bottom-full start-0 z-30 w-56 max-w-[52vw] rounded-lg bg-slate-800 px-3 py-2 text-xs leading-6 text-white shadow-md group-hover/help:visible group-focus-within/help:visible">
            اگر نام مشتری در فهرست نیست، ابتدا آن را در بخش مشتریان کاتالوگ ثبت کنید.
          </span>
        </div>}
      </div>}
      </div>
      {purposeId && !needsCustomer && <p className="text-xs leading-7 text-muted-foreground">این سفارش بدون مشتری ایجاد می‌شود؛ بعداً می‌توانید از شناسنامه دستگاه، مشتری را تخصیص دهید.</p>}
      <div className="grid items-start gap-3 md:grid-cols-2"><Select disabled={!!existingOrder} label="اولویت" value={priority} onChange={v=>{if(!existingOrder)setPriority(v);}}><option value="LOW">کم</option><option value="NORMAL">عادی</option><option value="HIGH">زیاد</option><option value="URGENT">فوری</option></Select><fieldset disabled={!!existingOrder} className="m-0 min-w-0 border-0 p-0"><DatePicker label="تاریخ تحویل مورد انتظار" value={dueAt} onChange={setDueAt}/></fieldset></div>
      <section className="space-y-3 rounded-xl border border-border p-3">
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-4 accent-primary" checked={hasForm} onChange={e=>{
            setHasForm(e.target.checked);
            if(!e.target.checked){setFiles([]);setNumber(existingOrder?.productionNumber ?? "");}
          }}/>آیا فرم سفارش تولید وجود دارد؟
        </label>
        {hasForm && <div className="grid items-start gap-3 md:grid-cols-2 [&_input:not([type=file])]:h-11 [&_button[data-ui-button]]:h-11">
          <Field label="شماره سفارش تولید"><Input dir="auto" required maxLength={80} pattern=".*\S.*" readOnly={!!existingOrder?.productionNumber} value={number} onChange={e=>setNumber(e.target.value)}/></Field>
          <div className="grid min-w-0 gap-1.5 text-sm"><label>فرم سفارش تولید</label><FileUpload inline hideLabel label="فرم سفارش تولید" files={files} onChange={setFiles}/></div>
        </div>}
      </section>
      <Field label="توضیحات سفارش"><textarea maxLength={3000} readOnly={!!existingOrder} className="min-h-20 resize-y rounded-lg border border-border bg-card px-3 py-2" value={notes} onChange={e => setNotes(e.target.value)}/></Field>
      </div> : <>
      <div className="space-y-4">{lines.map((line, index) => {
        const product = options.products.find(p => p.id === line.productModelId);
        const boms = bomsFor(line.productModelId);
        const suggested = (options.nextProductionId ?? 1) + index;
        const parentValue = line.parentUnitId ? `existing:${line.parentUnitId}` : line.parentLineIndex !== null ? `line:${line.parentLineIndex}:${line.parentUnitIndex}` : "";
        return <fieldset key={line.clientId} className="min-w-0 space-y-3 rounded-xl border border-border p-3 sm:p-4"><legend className="px-2 text-[13px] font-semibold">دستگاه {persianDigits(index + 1)}</legend><div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-[minmax(8rem,1fr)_minmax(8rem,0.9fr)_minmax(0,3.3fr)_minmax(10rem,1fr)]"><Field label={product?.unitType==="DAE"?"شناسه تولید مستقل DAE":"شناسه تولید"}>
          <Input required dir="ltr" inputMode="numeric" pattern="[0-9]+" maxLength={8} placeholder={String(suggested)}
            value={line.productionId ?? ""} onChange={e=>{
              const raw=latinDigits(e.target.value.trim());
              if(/^\d{0,8}$/.test(raw))change(index,{productionId:raw?Number(raw):undefined});
            }}/>
          <button type="button" className="text-xs text-primary hover:underline" onClick={()=>change(index,{productionId:suggested})}>استفاده از پیشنهاد {persianDigits(suggested)}</button>
        </Field><Select label="نوع محصول" value={line.family} onChange={v => changeProduct(index, v)}><option value="">انتخاب نوع محصول</option>{families.map(family => <option key={family} value={family}>{family}</option>)}</Select><SearchSelect label="مدل محصول" wideOptions value={line.productModelId} onChange={v => changeProduct(index, line.family, v)}
          options={[{value:"",label:line.family?"انتخاب مدل محصول":"ابتدا نوع محصول را انتخاب کنید"},
            ...options.products.filter(p=>p.active && p.family===line.family).map(p=>({
              value:p.id,label:p.partNumber+" — "+p.name+" · نسخه "+bomsFor(p.id).map(b=>persianDigits(b.version)).join(" و ")
            }))]}/><Select label="نسخه LOM" value={line.bomVersionId} onChange={v => change(index, { bomVersionId: v,customRows:undefined,customEditing:false })}><option value="">{line.productModelId && !boms.length ? "فاقد LOM" : "انتخاب نسخه LOM"}</option>{boms.map(b => <option key={b.id} value={b.id}>نسخه {persianDigits(b.version)} (استاندارد)</option>)}</Select></div>
        {line.family && !options.products.some(p => p.active && p.family === line.family) && <p className="text-sm text-muted-foreground">برای این نوع محصول هنوز مدل فعالی ثبت نشده است؛ اطلاعات مدل و LOM را در کاتالوگ تکمیل کنید.</p>}
        {product && !boms.length && <p className="text-sm text-warning">لیست قطعات این محصول هنوز ثبت نشده است؛ آن را در کاتالوگ تکمیل کنید.</p>}
        {product && line.bomVersionId && <OrderPartsPreview key={line.bomVersionId} bomId={line.bomVersionId} productId={product.id} quantity={1} customRows={line.customRows} onCustomize={rows=>change(index,{customRows:rows,customEditing:false})} onEditingChange={value=>change(index,{customEditing:value})}/>}
        {product?.unitType === "DAE" && <><Select label={`والد DAE دستگاه ${index + 1}`} value={parentValue} onChange={v => { const [kind, a, b] = v.split(":"); change(index, { parentUnitId: kind === "existing" ? a : null, parentLineIndex: kind === "line" ? Number(a) : null, parentUnitIndex: kind === "line" ? Number(b) : 0 }); }}><option value="">بدون والد (فقط پیش‌تولید بدون مشتری)</option>{lines.flatMap((other, i) => options.products.find(p => p.id === other.productModelId)?.unitType === "DPE" ? Array.from({ length: Math.min(100, Math.max(0, other.quantity)) }, (_, j) => <option key={`line-${i}-${j}`} value={`line:${i}:${j}`}>DPE دستگاه {persianDigits(i + 1)}</option>) : [])}{options.parents.filter(p => (customerId ? p.customerId === customerId : !customerName.trim() && p.customerId === null)).map(p => <option key={p.id} value={`existing:${p.id}`}>{p.identifier} · شناسه تولید {p.identifierSequence}</option>)}</Select><p className="text-xs leading-7 text-warning">قطعات سمت DPE، شامل کارت MiniSAS و کابل خارجی، باید هنگام اتصال DAE نیز بررسی شوند.</p></>}
        <Button type="button" variant="ghost" disabled={lines.length <= 1} onClick={() => setLines(current => current.filter((_, i) => i !== index).map(l => ({ ...l, parentLineIndex: l.parentLineIndex === null || l.parentLineIndex === index ? null : l.parentLineIndex > index ? l.parentLineIndex - 1 : l.parentLineIndex }))) }><Trash2 size={16}/>حذف دستگاه</Button></fieldset>;
      })}</div>
      <Button type="button" variant="outline" disabled={lines.length >= 20} onClick={() => setLines(current => [...current, freshLine()])}><Plus size={16}/>افزودن دستگاه</Button>
      </>}
    </> : <>
      <OrderConfirmation preview={preview} files={files}/>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>مشخصات سفارش و شناسه‌های پیشنهادی را تأیید می‌کنم</label>
      {preview.hasGap && <label className="flex min-h-11 items-center gap-3 text-sm text-warning"><input type="checkbox" required checked={gapConfirmed} onChange={e => setGapConfirmed(e.target.checked)}/>هشدار فاصله در شماره‌ها را بررسی و تأیید کردم</label>}
    </>}
    <div className="flex flex-wrap gap-3 border-t border-border pt-4">{step>0 && <Button type="button" variant="outline" onClick={()=>goBack(step-1)}>مرحله قبل</Button>}<Button key={step} type="submit" disabled={busy || !purposeId || !!preview && (!confirmed || preview.hasGap && !gapConfirmed) || choosing && !preview && lines.some(l => !l.productModelId || !l.bomVersionId || !!l.customEditing) || needsCustomer && !customerId}>{busy ? "در حال پردازش…" : preview ? "ثبت نهایی سفارش" : choosing ? "بازبینی سفارش" : "ادامه و تعیین دستگاه"}</Button><Button type="button" variant="outline" onClick={onCancel}>انصراف</Button></div>
  </fieldset></form>;
}
