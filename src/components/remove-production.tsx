"use client";
import { useId, useRef, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestJson } from "@/modules/auth/client";
import { persianDigits } from "@/lib/date";
import type { removeProduction } from "@/modules/production/removal";

const names={customers:"مشتری",orders:"سفارش",units:"دستگاه"};
type Kind=keyof typeof names;
type Preview=Awaited<ReturnType<typeof removeProduction>>;

function RemovalSummary({kind,preview}:{kind:Kind;preview:Preview}){
  const {devices,parts,dependencies:d}=preview;
  const device=devices[0];
  const free=parts.filter(p=>p.disposition==="FREE").length;
  const related=[
    ["ردیف سفارش",d.orderLines],["فرم سفارش",d.orderFiles],["مرحله تولید",d.stages],
    ["چک‌لیست",d.checklists],["فایل مرحله",d.stageFiles],["پیوند سند",d.documentLinks],
    ["درخواست تغییر قطعات",d.changes],
  ] as const;
  return <div className="space-y-4 leading-7">
    <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900">
      {kind==="units" ? <>
        <p>دستگاه <bdi>{device.model}</bdi> با شناسه تولید <strong>{persianDigits(device.sequence)}</strong> مربوط به سفارش <bdi className="font-bold">{device.order}</bdi> است.</p>
        {device.originalOrder!==device.order && <p>سفارش اولیه <bdi>{device.originalOrder}</bdi></p>}
        <p>با تأیید شما، دستگاه و وابستگی‌های آن حذف می‌شوند. سفارش و مشتری باقی می‌مانند.</p>
      </> : kind==="orders" ? <p>{devices.length
        ? <>با حذف این سفارش، <strong>{persianDigits(devices.length)} دستگاه</strong> و وابستگی‌های زیر نیز حذف می‌شوند.</>
        : "این سفارش و وابستگی‌های آن حذف می‌شوند. دستگاهی به آن متصل نیست."}</p> :
        <p>با حذف مشتری، {persianDigits(preview.orders.length)} سفارش و {persianDigits(devices.length)} دستگاه مرتبط به همراه وابستگی‌هایشان حذف می‌شوند.</p>}
    </div>
    {kind==="customers" && preview.orders.length>0 && <details>
      <summary className="cursor-pointer font-semibold">سفارش‌های مرتبط ({persianDigits(preview.orders.length)})</summary>
      <div className="flex flex-wrap gap-2">{preview.orders.map(n=><bdi key={n}>{n}</bdi>)}</div>
    </details>}
    {kind!=="units" && devices.length>0 && <section>
      <h3 className="mb-1 font-semibold">دستگاه‌های مشمول حذف</h3>
      <ul className="max-h-36 divide-y divide-border overflow-auto rounded-lg bg-muted px-3">
        {devices.map(u=><li key={u.sequence} className="flex flex-wrap items-center justify-between gap-2 py-1">
          <span>شناسه تولید <strong>{persianDigits(u.sequence)}</strong></span>
          <bdi>{u.type} · {u.model}</bdi>{kind==="customers" && <bdi>{u.order}</bdi>}
        </li>)}
      </ul>
    </section>}
    {related.some(([,n])=>n>0) && <section>
      <h3 className="mb-2 font-semibold">وابستگی‌هایی که از پروندهٔ فعال خارج می‌شوند</h3>
      <ul className="flex flex-wrap gap-2">{related.map(([label,count])=>count>0 &&
        <li key={label} className="rounded-lg bg-muted px-2.5 text-xs leading-7">{persianDigits(count)} {label}</li>)}</ul>
    </section>}
    <section>
      <h3 className="font-semibold">قطعات نصب‌شده ({persianDigits(parts.length)})</h3>
      {parts.length===0 ? <p className="text-muted-foreground">قطعه‌ای نصب نشده است.</p> : <>
        <p>اتصال قطعات به دستگاه قطع می‌شود و {persianDigits(free)} قطعه برای استفادهٔ مجدد آزاد می‌شود. سوابق تست و نصب حفظ می‌شوند.</p>
        {free<parts.length && <p className="text-danger">{persianDigits(parts.length-free)} قطعهٔ ردشده در وضعیت معیوب قرار می‌گیرد.</p>}
        <div className="mt-2 max-h-52 overflow-auto rounded-xl border border-border">
          <table className="w-full text-right text-xs">
            <thead className="sticky top-0 bg-muted"><tr><th className="p-2">شناسه تولید</th><th className="p-2">قطعه / مدل</th><th className="p-2">سریال</th></tr></thead>
            <tbody>{parts.map(p=><tr key={p.id} className="border-t border-border">
              <td className="p-2 tabular-nums">{persianDigits(p.sequence)}</td>
              <td className="p-2"><bdi>{p.name}</bdi><div dir="ltr" className="text-right text-muted-foreground">{p.model}</div></td>
              <td className="break-all p-2"><bdi>{p.serial||"بدون سریال"}</bdi>{p.disposition==="DEFECTIVE" && <div className="text-danger">معیوب</div>}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </section>
    <p className="text-xs leading-6 text-muted-foreground">سوابق برای پیگیری در پایگاه داده حفظ می‌شوند. بازگردانی از این صفحه امکان‌پذیر نیست.</p>
  </div>;
}

export function RemoveProduction({kind,id}:{kind:Kind;id:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const title=useId();
  const [preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function submit(confirmation?:string){
    if(busy)return;
    setBusy(true);setError("");
    try{
      const data=await requestJson("/api/admin/removal","POST",{kind,id,confirmation});
      if(confirmation){window.location.reload();return;}
      setPreview(data);
    }catch(e){setError((e as Error).message);setPreview(null);}
    finally{setBusy(false);}
  }
  return <>
    <button type="button" aria-label={"حذف "+names[kind]} title={"حذف "+names[kind]}
      className="inline-flex size-9 items-center justify-center rounded-lg align-middle text-danger hover:bg-red-50 focus-visible:outline-2"
      onClick={()=>{setPreview(null);dialog.current?.showModal();void submit();}}>
      <Trash2 size={17} aria-hidden/>
    </button>
    <dialog ref={dialog} dir="rtl" aria-labelledby={title} onCancel={e=>{if(busy)e.preventDefault();}}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-2xl border border-border bg-card p-0 text-right text-sm whitespace-normal text-foreground shadow-xl backdrop:bg-slate-950/45">
      <div className="flex max-h-[89dvh] flex-col">
        <h2 id={title} className="flex items-center gap-2 border-b border-border p-5 text-lg font-bold">
          <TriangleAlert className="shrink-0 text-danger" aria-hidden size={21}/>حذف {names[kind]}
          {preview && <bdi className="truncate">{kind==="units"?persianDigits(preview.label):preview.label}</bdi>}
        </h2>
        <div className="min-h-0 overflow-y-auto p-5">
          {busy&&!preview && <p role="status">در حال بررسی وابستگی‌ها…</p>}
          {error && <p role="alert" className="text-danger">{error}</p>}
          {preview && <RemovalSummary kind={kind} preview={preview}/>}
        </div>
        <div className="flex flex-wrap justify-end gap-3 border-t border-border p-4">
          <Button type="button" variant="outline" disabled={busy} onClick={()=>dialog.current?.close()}>{error?"بستن":"انصراف"}</Button>
          {preview && <Button type="button" className="bg-red-700 text-white hover:bg-red-800" disabled={busy} onClick={()=>void submit(preview.token)}>
            {busy?"در حال حذف…":preview.parts.length?"تأیید حذف و جداسازی قطعات":"تأیید حذف"}
          </Button>}
        </div>
      </div>
    </dialog>
  </>;
}
