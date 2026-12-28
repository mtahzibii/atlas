"use client";
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { jalaliDate, persianDigits } from "@/lib/date";
import { PartsTable } from "./order-parts-preview";
import type { OrderPreview } from "./types";

const priorities: Record<string, string> = { LOW: "کم", NORMAL: "عادی", HIGH: "زیاد", URGENT: "فوری" };
export function OrderConfirmation({ preview, files }: { preview: OrderPreview; files: File[] }) {
  const order = preview.order;
  const [urls,setUrls]=useState<string[]>([]);
  useEffect(()=>{const next=files.map(file=>URL.createObjectURL(file));setUrls(next);return()=>next.forEach(url=>URL.revokeObjectURL(url));},[files]);
  return <div className="min-w-0 space-y-5" aria-label="پیش‌نمایش کامل سفارش">
    <section className="rounded-xl border border-border bg-background/50 p-5"><h3 className="mb-4 text-lg font-bold">مشخصات سفارش</h3><dl className="grid gap-px overflow-hidden rounded-lg border border-border bg-border text-sm md:grid-cols-2">
      {[["شناسه سفارش",order.number],["شماره سفارش تولید",order.productionNumber || "—"],["هدف تولید", order.purpose.name], ["اولویت", priorities[order.priority]], ["تاریخ پیش‌نمایش سفارش", jalaliDate(preview.generatedAt)], ["موعد تحویل", order.dueAt ? jalaliDate(order.dueAt) : "تعیین نشده"], ["تعداد کل دستگاه‌ها", persianDigits(preview.units.length)]].map(([label, value]) => <div key={label} className="bg-card p-3"><dt className="mb-1 text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}
      <div className="bg-card p-3"><dt className="mb-1 text-xs text-muted-foreground">فرم سفارش تولید</dt><dd className="flex flex-wrap gap-3">{files.map((file,i)=>urls[i] && <a key={urls[i]} href={urls[i]} target="_blank" rel="noopener noreferrer" download={file.type==="application/pdf" || /^image\/(png|jpeg|webp|gif)$/.test(file.type)?undefined:file.name} className="text-primary underline underline-offset-4">مشاهده{files.length>1?" "+persianDigits(i+1):""}</a>)}{!files.length && "—"}</dd></div>
      {order.notes && <div className="bg-card p-3 md:col-span-2"><dt className="mb-1 text-xs text-muted-foreground">توضیحات سفارش</dt><dd className="whitespace-pre-wrap break-words leading-7">{order.notes}</dd></div>}
    </dl></section>
    {preview.lines.map(line => <section key={line.position} className="min-w-0 space-y-4 rounded-xl border border-border p-5"><h3 className="text-lg font-bold">دستگاه {persianDigits(line.position + 1)}</h3><dl className="grid gap-3 text-sm md:grid-cols-3 [&>div]:rounded-lg [&>div]:border [&>div]:border-border [&>div]:bg-muted/30">{[["نوع دستگاه (خانواده)", line.product.family], ["مدل محصول", line.product.partNumber], ["نام مدل", line.product.name], ["ساختار دستگاه", line.product.unitType], ["نسخه LOM", persianDigits(line.bom.version)], ["برند شاسی", line.product.chassisBrand || "ثبت نشده"], ["کنترلر", line.product.controllerModel || "ثبت نشده"]].map(([label, value]) => <div key={label} className="bg-card p-3"><dt className="mb-1 text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl><div className="grid gap-2">{preview.units.filter(u=>u.line===line.position).map(u=><dl key={u.identifier} className={"grid min-w-0 gap-2 text-right text-sm "+(u.parentIdentifier?"lg:grid-cols-3":"sm:grid-cols-2")}>
        <div className="min-w-0 rounded-lg border border-primary/20 bg-primary/5 p-3">
          <dt className="mb-1 text-xs text-muted-foreground">شناسه دستگاه</dt>
          <dd><strong data-device-identifier dir="ltr" className="block break-all text-right font-mono leading-6">{u.identifier}</strong></dd>
        </div>
        <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3">
          <dt className="mb-1 text-xs text-muted-foreground">شناسه تولید</dt>
          <dd dir="ltr" className="text-right font-mono font-bold leading-6">{u.sequence ?? "—"}</dd>
        </div>
        {u.parentIdentifier && <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3"><dt className="mb-1 text-xs text-muted-foreground">شناسه DPE والد</dt><dd dir="ltr" className="break-all text-right font-mono font-bold leading-6">{u.parentIdentifier}</dd></div>}
      </dl>)}</div>
      <details open className="group rounded-xl bg-background/50 p-4"><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden"><span>لیست قطعات — LOM نسخه {persianDigits(line.bom.version)}</span><ChevronDown size={20} className="shrink-0 transition-transform group-open:rotate-180"/></summary><div className="pt-3"><PartsTable showAll rows={line.bom.rows} quantity={line.quantity}/></div></details>
    </section>)}
    {preview.warnings.map(warning => <p key={warning} className="rounded-xl bg-amber-50 p-3 text-sm leading-8 text-warning">{warning}</p>)}
    <p className="text-xs text-muted-foreground">شناسه‌ها هنگام ثبت نهایی قطعی می‌شوند.</p>
  </div>;
}
