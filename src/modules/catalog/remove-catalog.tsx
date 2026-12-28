"use client";
import {useId,useRef,useState} from "react";
import {Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {requestJson} from "@/modules/auth/client";
import {persianDigits} from "@/lib/date";
import type {retireCatalog} from "./retirement";

type Preview=Awaited<ReturnType<typeof retireCatalog>>;
export function RemoveCatalog({kind,id,name,reload}:{kind:"parts"|"products"|"categories"|"boms";id:string;name:string;reload:()=>Promise<void>}){
  const dialog=useRef<HTMLDialogElement>(null),title=useId();
  const [preview,setPreview]=useState<Preview>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function submit(confirmation?:string){
    setBusy(true);setError("");
    if(!confirmation){setPreview(undefined);dialog.current?.showModal();}
    try {
      const result=await requestJson("/api/catalog/removal","POST",{kind,id,confirmation});
      if(!confirmation)setPreview(result);
      else {dialog.current?.close();await reload();}
    }catch(e){setPreview(undefined);setError((e as Error).message);}
    finally{setBusy(false);}
  }
  return <>
    <button type="button" className="inline-flex size-10 items-center justify-center rounded-lg text-danger hover:bg-red-50 focus-visible:ring-2" title={"حذف "+name} aria-label={"حذف "+name} disabled={busy} onClick={()=>void submit()}><Trash2 size={17}/></button>
    <dialog ref={dialog} aria-labelledby={title} dir="rtl" onCancel={e=>{if(busy)e.preventDefault();}} className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-lg space-y-4 overflow-auto rounded-2xl bg-card p-5 text-right text-sm whitespace-normal text-foreground shadow-xl backdrop:bg-slate-950/45">
      <h2 id={title} className="font-bold">حذف <bdi>{preview?.label??name}</bdi> از کاتالوگ</h2>
      {busy&&!preview&&<p role="status">بررسی وابستگی‌ها…</p>}
      {error&&<p role="alert" className="text-danger">{error}</p>}
      {preview&&<div className="space-y-3 leading-7">
        {preview.parts>0?<p className="text-danger">ابتدا {persianDigits(preview.parts)} قطعه این دسته را منتقل یا حذف کنید.</p>:<>
          {kind==="boms" && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><strong>محصول مرتبط با این نسخه</strong><ul>{preview.products.map(p=><li key={p.partNumber}>{p.name} · <bdi>{p.partNumber}</bdi></li>)}</ul></div>}
          {preview.devices.length>0&&<div className="rounded-lg bg-amber-50 p-3 text-amber-950">در سوابق {persianDigits(preview.devices.length)} دستگاه استفاده شده است.
          <details open={kind==="boms"}><summary className="cursor-pointer">شناسه‌های تولید</summary>{preview.devices.map(x=>persianDigits(x)).join("، ")}</details></div>}
          {kind!=="boms"&&preview.versions.length>0&&<details open className="rounded-lg bg-red-50 p-3 text-red-900"><summary className="cursor-pointer">{persianDigits(preview.versions.length)} نسخه LOM وابسته هم از انتخاب برای تولید جدید خارج می‌شود.</summary>
          {preview.versions.map(v=><bdi key={v} className="block">{v}</bdi>)}
          {kind==="parts"&&<p>برای ادامه تولید با قطعه جایگزین، ابتدا نسخه جدید LOM را منتشر کنید.</p>}</details>}
          <p>این مورد دیگر برای تولید جدید قابل انتخاب نیست. سفارش‌ها، دستگاه‌ها و سوابق قبلی حفظ می‌شوند.</p>
        </>}
      </div>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>dialog.current?.close()}>انصراف</Button>
        {preview&&!preview.parts&&<Button type="button" className="bg-red-700 text-white hover:bg-red-800" disabled={busy} onClick={()=>void submit(preview.token)}>تأیید حذف</Button>}
      </div>
    </dialog>
  </>;
}
